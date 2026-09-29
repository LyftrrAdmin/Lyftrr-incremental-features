import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { eq } from 'drizzle-orm';
import { DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES } from '@lyftrr/constants';
import { config } from '../config';
import { getDb } from '../db';
import { sessions, sessionPayments, serviceOfferings } from '../db/schema';
import { verifiedClerkUserId } from '../lib/clerk-auth';
import { users } from '../db/schema';
import {
  createSessionOrder,
  handlePaymentCaptured,
  raiseDispute,
  getDisputeEvidenceUrl,
  DisputeError,
} from '../services/session-payment';
import { checkIsAdmin } from '../lib/require-admin';
import { z } from 'zod';
import {
  authenticateTrajectoryRequest,
  requireRiserOrBoth,
  requireLifterOrBoth,
} from '../middleware/trajectory-auth';
import { sendValidationError } from '../lib/api-errors';
import { businessLogger } from '../lib/business-log';
import {
  bookSessionRequestSchema,
  rescheduleRequestSchema,
  respondToRescheduleRequestSchema,
  cancelSessionRequestSchema,
  listSessionsQuerySchema,
  listSessionsResponseSchema,
  sessionViewSchema,
  sessionDetailSchema,
  declineResponseSchema,
  sessionRoomResponseSchema,
  bookSessionResponseSchema,
  updateSessionSummaryRequestSchema,
  updateSessionAgendaRequestSchema,
} from '../contracts/sessions';
import {
  bookSession,
  listSessions,
  getSessionForUser,
  transitionSession,
  declineSession,
  rescheduleSession,
  respondToReschedule,
  updateSessionSummary,
  updateSessionAgenda,
  TierForbiddenError,
  SessionQuotaReachedError,
  SessionNotFoundError,
  SessionForbiddenError,
  InvalidTransitionError,
  SlotUnavailableError,
  WeeklyCapReachedError,
  AlreadyRequestedError,
  BookingValidationError,
  PaymentRequiredError,
} from '../services/sessions.service';
import {
  acceptSessionAndCreateRoom,
  cancelSessionAndDisableRoom,
  createSessionRoomForUser,
  SessionJoinWindowError,
  VideoProviderError,
  VideoServiceNotConfiguredError,
} from '../services/video.service';
import {
  resolveSessionInvoice,
  renderSessionInvoicePdf,
  InvoiceNotAvailableError,
} from '../services/session-invoice.service';
import { ZohoUnavailableError } from '../lib/zoho-books';
import { sendInvoicePdf, sendInvoiceNotAvailable, sendInvoiceUnavailable } from '../lib/invoice-response';
import { createRateLimitMiddleware } from '../middleware/rate-limit';
import {
  submitFeedback,
  getSessionFeedback,
  SubmissionWindowClosedError,
  AlreadyGaveFeedbackError,
} from '../services/feedback.service';
import {
  submitRiserFeedbackRequestSchema,
  submitLifterFeedbackRequestSchema,
  feedbackViewSchema,
  sessionFeedbackPairSchema,
  reportIssueRequestSchema,
} from '../contracts/feedback';
import {
  postSessionMessage,
  getSessionMessages,
  getMessageAttachmentUrl,
  toggleMessageReaction,
  ChatAttachmentError,
} from '../services/session-messages.service';
import {
  postMessageRequestSchema,
  sessionMessageViewSchema,
  sessionMessagesResponseSchema,
  toggleReactionRequestSchema,
} from '../contracts/session-messages';

export const sessionsRouter = Router();

const disputeEvidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES, files: 1 },
});

const chatAttachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES, files: 1 },
});

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

/** Map a service error to an HTTP response. Returns true if handled. */
function handleServiceError(res: Response, err: unknown): boolean {
  if (err instanceof TierForbiddenError)    { res.status(403).json({ error: 'plan_upgrade_required' }); return true; }
  if (err instanceof SessionQuotaReachedError) { res.status(403).json({ error: 'session_quota_reached' }); return true; }
  if (err instanceof SessionNotFoundError)  { res.status(404).json({ error: 'session_not_found' }); return true; }
  if (err instanceof SessionForbiddenError) { res.status(403).json({ error: 'forbidden' }); return true; }
  if (err instanceof SlotUnavailableError)  { res.status(409).json({ error: 'slot_unavailable' }); return true; }
  if (err instanceof WeeklyCapReachedError) { res.status(409).json({ error: 'weekly_cap_reached' }); return true; }
  if (err instanceof AlreadyRequestedError) { res.status(409).json({ error: 'already_requested' }); return true; }
  if (err instanceof InvalidTransitionError){ res.status(409).json({ error: 'invalid_transition', message: err.message }); return true; }
  if (err instanceof BookingValidationError){ res.status(400).json({ error: err.message }); return true; }
  if (err instanceof PaymentRequiredError)  { res.status(402).json({ error: 'payment_required' }); return true; }
  if (err instanceof SessionJoinWindowError) { res.status(403).json({ error: 'outside_join_window' }); return true; }
  if (err instanceof VideoServiceNotConfiguredError) { res.status(503).json({ error: 'video_not_configured' }); return true; }
  if (err instanceof VideoProviderError) { res.status(502).json({ error: 'video_provider_error', message: err.message }); return true; }
  if (err instanceof SubmissionWindowClosedError) { res.status(410).json({ error: 'submission_window_closed' }); return true; }
  if (err instanceof AlreadyGaveFeedbackError) { res.status(409).json({ error: 'already_gave_feedback' }); return true; }
  if (err instanceof InvoiceNotAvailableError) { sendInvoiceNotAvailable(res, err.userMessage); return true; }
  if (err instanceof ZohoUnavailableError) { sendInvoiceUnavailable(res); return true; }
  return false;
}

function parseId(req: Request, res: Response): string | null {
  const parse = z.string().uuid().safeParse(req.params.id);
  if (!parse.success) {
    res.status(400).json({ error: 'invalid_session_id' });
    return null;
  }
  return parse.data;
}

// GET /api/sessions — the caller's own sessions. Optional filters:
//   ?status=PENDING            one status
//   ?status=PENDING,ACCEPTED   several (comma-separated or repeated ?status=)
//   ?role=riser | ?role=lifter narrow to the side the caller is on
//   ?page=1&limit=20           paginate (newest first; limit max 50)
sessionsRouter.get('/', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const parsed = listSessionsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_query', parsed.error.flatten());
    return;
  }

  const result = await listSessions(ctx, parsed.data);
  res.status(200).json(listSessionsResponseSchema.parse(result));
});

// GET /api/sessions/:id — one session the caller participates in.
sessionsRouter.get('/:id', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  try {
    const session = await getSessionForUser(ctx, id);
    res.status(200).json(sessionDetailSchema.parse(session));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// GET /api/sessions/:id/invoice — streams a real PDF invoice. The Riser gets
// the Zoho Books GST invoice; the Lifter gets the platform session summary.
// 409 `invoice_not_available` if no captured payment exists yet, or the Riser's
// Zoho invoice hasn't been created yet; 503 `service_unavailable` if Zoho
// can't serve an invoice that exists (never returns a fabricated/blank PDF).
sessionsRouter.get('/:id/invoice', createRateLimitMiddleware('invoice-download'), async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  try {
    const invoice = await resolveSessionInvoice(ctx, id);
    const filename = `lyftrr-invoice-${id}.pdf`;
    if (invoice.kind === 'zoho') {
      sendInvoicePdf(res, filename, invoice.pdf);
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    renderSessionInvoicePdf(invoice.data).pipe(res);
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/book — Riser books a slot. Accelerate-tier only (403 otherwise).
sessionsRouter.post('/book', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const parsed = bookSessionRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const result = await bookSession(ctx, parsed.data);
    businessLogger(req)?.info({ event: 'session.booked', userId: ctx.userId, sessionId: result.id });
    res.status(201).json(bookSessionResponseSchema.parse(result));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/room — create/reuse the 100ms room and return the
// caller's join token for the scheduled session window.
sessionsRouter.post('/:id/room', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  try {
    const room = await createSessionRoomForUser(ctx, id);
    businessLogger(req)?.info({ event: 'session.video_room_issued', userId: ctx.userId, sessionId: id, role: room.role });
    res.status(200).json(sessionRoomResponseSchema.parse(room));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/accept — Lifter accepts, then the backend creates the
// 100ms room and promotes the session to SCHEDULED. If room creation fails, the
// session remains ACCEPTED so it can be retried/recovered explicitly.
sessionsRouter.post('/:id/accept', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  // No fund-account guard here anymore — a Lifter can accept before adding a
  // payout method. releaseEscrow (session-payment.ts) already handles that
  // case at actual payout time: it notifies the Lifter and defers rather than
  // failing silently, and an admin can manually retry once one's added (see
  // routes/admin/stuck-payouts.ts).
  try {
    const session = await acceptSessionAndCreateRoom(ctx, id);
    businessLogger(req)?.info({ event: 'session.accept', userId: ctx.userId, sessionId: id, status: session.status });
    res.status(200).json(sessionViewSchema.parse(session));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/decline — Lifter declines; response carries alternatives.
sessionsRouter.post('/:id/decline', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  try {
    const result = await declineSession(ctx, id);
    businessLogger(req)?.info({ event: 'session.declined', userId: ctx.userId, sessionId: id, alternatives: result.alternatives.length });
    res.status(200).json(declineResponseSchema.parse(result));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/reschedule — either participant proposes a new
// (validated) time; the other party must respond via /respond-to-reschedule.
sessionsRouter.post('/:id/reschedule', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  const parsed = rescheduleRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const session = await rescheduleSession(ctx, id, parsed.data);
    businessLogger(req)?.info({ event: 'session.rescheduled', userId: ctx.userId, sessionId: id });
    res.status(200).json(sessionViewSchema.parse(session));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/respond-to-reschedule — whichever party did NOT
// propose the alternative time (set via /reschedule) accepts or rejects it.
// Rejecting refunds the pre-escrow payment and returns alternative Lifters,
// same as /decline.
sessionsRouter.post('/:id/respond-to-reschedule', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  const parsed = respondToRescheduleRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const result = await respondToReschedule(ctx, id, parsed.data.action);
    businessLogger(req)?.info({
      event: 'session.respond_to_reschedule',
      userId: ctx.userId,
      sessionId: id,
      action: parsed.data.action,
    });
    res.status(200).json(declineResponseSchema.parse(result));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/cancel — participant cancels; if a 100ms room exists,
// disable it before marking the Lyftrr session cancelled.
sessionsRouter.post('/:id/cancel', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  const parsed = cancelSessionRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const session = await cancelSessionAndDisableRoom(ctx, id, new Date(), parsed.data.reason);
    businessLogger(req)?.info({ event: 'session.cancel', userId: ctx.userId, sessionId: id });
    res.status(200).json(sessionViewSchema.parse(session));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// GET /api/sessions/:id/feedback — both sides of this session's feedback,
// relative to the caller (`given` = what they left, `received` = what the other
// party left about them). Either participant may read it.
sessionsRouter.get('/:id/feedback', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  try {
    const feedback = await getSessionFeedback(ctx, id);
    res.status(200).json(sessionFeedbackPairSchema.parse(feedback));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/feedback — Riser rates the Lifter after a COMPLETED
// session (public review). Enforced: riser-side only, COMPLETED, 72h window,
// one per session.
sessionsRouter.post('/:id/feedback', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }
  const id = parseId(req, res);
  if (!id) return;

  const parsed = submitRiserFeedbackRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const feedback = await submitFeedback(ctx, id, 'riser', parsed.data);
    businessLogger(req)?.info({ event: 'session.feedback', userId: ctx.userId, sessionId: id, role: 'riser' });
    res.status(201).json(feedbackViewSchema.parse(feedback));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/lifter-feedback — Lifter rates the Riser (private).
// Same rules as /feedback, lifter-side.
sessionsRouter.post('/:id/lifter-feedback', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireLifterOrBoth(ctx)) {
    res.status(403).json({ error: 'lifter_only' });
    return;
  }
  const id = parseId(req, res);
  if (!id) return;

  const parsed = submitLifterFeedbackRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const feedback = await submitFeedback(ctx, id, 'lifter', parsed.data);
    businessLogger(req)?.info({ event: 'session.feedback', userId: ctx.userId, sessionId: id, role: 'lifter' });
    res.status(201).json(feedbackViewSchema.parse(feedback));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// PATCH /api/sessions/:id/summary — Lifter writes/edits their manual session
// recap, shown to the Riser on Session Completed. COMPLETED sessions only;
// re-callable any number of times (edit, not one-shot).
sessionsRouter.patch('/:id/summary', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireLifterOrBoth(ctx)) {
    res.status(403).json({ error: 'lifter_only' });
    return;
  }
  const id = parseId(req, res);
  if (!id) return;

  const parsed = updateSessionSummaryRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const session = await updateSessionSummary(ctx, id, parsed.data.summary);
    businessLogger(req)?.info({ event: 'session.summary_updated', userId: ctx.userId, sessionId: id });
    res.status(200).json(sessionViewSchema.parse(session));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// PATCH /api/sessions/:id/agenda — Lifter sets/edits the session-specific
// agenda shown on the Live Session screen. Editable any time before the
// session reaches a terminal state; re-callable any number of times.
sessionsRouter.patch('/:id/agenda', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireLifterOrBoth(ctx)) {
    res.status(403).json({ error: 'lifter_only' });
    return;
  }
  const id = parseId(req, res);
  if (!id) return;

  const parsed = updateSessionAgendaRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const session = await updateSessionAgenda(ctx, id, parsed.data.agenda);
    businessLogger(req)?.info({ event: 'session.agenda_updated', userId: ctx.userId, sessionId: id });
    res.status(200).json(sessionViewSchema.parse(session));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// GET /api/sessions/:id/messages — the session's in-session chat transcript,
// oldest first. Either participant may read it.
sessionsRouter.get('/:id/messages', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  try {
    const messages = await getSessionMessages(ctx, id);
    res.status(200).json(sessionMessagesResponseSchema.parse({ messages }));
  } catch (err) {
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/messages — persists one in-session chat message
// (dual-written by the frontend alongside 100ms's own ephemeral broadcast).
// Multipart: content as an optional field, attachment (optional) as a file —
// same shape as report-issue/support-tickets. At least one of the two is required.
sessionsRouter.post('/:id/messages', (req, res) => {
  chatAttachmentUpload.single('attachment')(req, res, (uploadErr) => {
    void (async () => {
      if (uploadErr) {
        const code =
          uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
            ? 'file_too_large'
            : 'upload_failed';
        res.status(400).json({ error: code });
        return;
      }

      const ctx = await authOr401(req, res);
      if (!ctx) return;
      const id = parseId(req, res);
      if (!id) return;

      const parsed = postMessageRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        sendValidationError(res, 'invalid_body', parsed.error.flatten());
        return;
      }

      try {
        const message = await postSessionMessage(
          ctx,
          id,
          parsed.data.content ?? null,
          req.file
            ? { buffer: req.file.buffer, mimetype: req.file.mimetype, originalFilename: req.file.originalname }
            : null,
        );
        res.status(201).json(sessionMessageViewSchema.parse(message));
      } catch (err) {
        if (err instanceof ChatAttachmentError) {
          res.status(400).json({ error: err.code });
          return;
        }
        if (!handleServiceError(res, err)) throw err;
      }
    })().catch(() => {
      if (!res.headersSent) res.status(500).json({ error: 'internal_error' });
    });
  });
});

// GET /api/sessions/:id/messages/:messageId/attachment-url — participant-only;
// 404 (not 403) for anyone else, or when the message has no attachment, so a
// guess can't confirm either the message's or the attachment's existence.
sessionsRouter.get('/:id/messages/:messageId/attachment-url', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;
  const messageIdParse = z.string().uuid().safeParse(req.params['messageId']);
  if (!messageIdParse.success) {
    res.status(400).json({ error: 'invalid_message_id' });
    return;
  }

  try {
    const url = await getMessageAttachmentUrl(ctx, id, messageIdParse.data);
    res.json({ url });
  } catch (err) {
    if (err instanceof ChatAttachmentError) {
      res.status(404).json({ error: err.code });
      return;
    }
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/messages/:messageId/reactions — toggles the caller's
// reaction on a message (adds it if absent, removes it if already present).
sessionsRouter.post('/:id/messages/:messageId/reactions', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;
  const messageIdParse = z.string().uuid().safeParse(req.params['messageId']);
  if (!messageIdParse.success) {
    res.status(400).json({ error: 'invalid_message_id' });
    return;
  }

  const parsed = toggleReactionRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const reactions = await toggleMessageReaction(ctx, id, messageIdParse.data, parsed.data.emoji);
    res.status(200).json({ reactions });
  } catch (err) {
    if (err instanceof ChatAttachmentError) {
      res.status(404).json({ error: err.code });
      return;
    }
    if (!handleServiceError(res, err)) throw err;
  }
});

// POST /api/sessions/:id/{start|complete} — state-machine transitions.
//
// start (→IN_PROGRESS) stays a placeholder: in practice it's driven by the
// 100ms peer_joined webhook (video.service.ts), not called from here.
//
// complete (→COMPLETED) is a real, Lifter-only feature: "End Session" on the
// live call, mirroring Zoom's host-only "End Meeting for All" — deliberately
// separate from either party's own "Leave", which never ends it for anyone
// else. The 100ms session_ended webhook is still the normal path for a call
// that runs to its scheduled end, but it never completes a session early on
// its own (see the scheduled-end check in handleHmsWebhookEvent) — this is
// the only way to end one before that time.

for (const action of ['start', 'complete'] as const) {
  sessionsRouter.post(`/:id/${action}`, async (req, res) => {
    const ctx = await authOr401(req, res);
    if (!ctx) return;
    const id = parseId(req, res);
    if (!id) return;

    try {
      const session = await transitionSession(action, id, ctx);
      businessLogger(req)?.info({ event: `session.${action}`, userId: ctx.userId, sessionId: id });
      res.status(200).json(sessionViewSchema.parse(session));
    } catch (err) {
      if (!handleServiceError(res, err)) throw err;
    }
  });
}

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

// PATCH /api/sessions/:id/accept
// Lifter accepts a PENDING session. Blocked if the lifter has no fund account registered in
// RazorPayX — without one the escrow release has nowhere to send the payout.
// sessionsRouter.patch(
//   '/:id/accept',
//   asyncRoute(async (req, res) => {
//     const clerkId = await verifiedClerkUserId(req);
//     if (!clerkId) {
//       res.status(401).json({ error: 'unauthorized' });
//       return;
//     }

//     const db = getDb();
//     const [caller] = await db
//       .select({ id: users.id })
//       .from(users)
//       .where(eq(users.clerk_id, clerkId))
//       .limit(1);

//     if (!caller) {
//       res.status(401).json({ error: 'user_not_found' });
//       return;
//     }

//     const [session] = await db
//       .select()
//       .from(sessions)
//       .where(eq(sessions.id, req.params['id'] as string))
//       .limit(1);

//     if (!session) {
//       res.status(404).json({ error: 'session_not_found' });
//       return;
//     }

//     if (session.lifter_id !== caller.id) {
//       res.status(403).json({ error: 'forbidden' });
//       return;
//     }

//     if (session.status !== 'PENDING') {
//       res.status(409).json({ error: 'session_not_pending', current_status: session.status });
//       return;
//     }

//     // Guard: lifter must have a RazorPayX fund account registered before accepting.
//     // Without one the 48h escrow release will have no destination to pay out to.
//     const [profile] = await db
//       .select({ razorpayx_contact_id: profiles.razorpayx_contact_id })
//       .from(profiles)
//       .where(eq(profiles.user_id, caller.id))
//       .limit(1);

//     if (!profile?.razorpayx_contact_id) {
//       res.status(400).json({
//         error: 'fund_account_required',
//         message: 'Add a bank account or UPI ID in your profile settings before accepting sessions.',
//       });
//       return;
//     }

//     await db
//       .update(sessions)
//       .set({ status: 'ACCEPTED' })
//       .where(eq(sessions.id, session.id));

//     res.json({ ok: true, status: 'ACCEPTED' });
//   }),
// );

// POST /api/sessions/:id/create-order
// Creates a Razorpay order for the given session. Caller must be the riser on that session.
sessionsRouter.post(
  '/:id/create-order',
  asyncRoute(async (req, res) => {
    const clerkId = await verifiedClerkUserId(req);
    if (!clerkId) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }

    const db = getDb();
    const [caller] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.clerk_id, clerkId))
      .limit(1);

    if (!caller) {
      res.status(401).json({ error: 'user_not_found' });
      return;
    }

    const [session] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, req.params['id'] as string))
      .limit(1);

    if (!session) {
      res.status(404).json({ error: 'session_not_found' });
      return;
    }

    if (session.riser_id !== caller.id) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    // Idempotent — return existing order if already created
    const [existing] = await db
      .select()
      .from(sessionPayments)
      .where(eq(sessionPayments.session_id, session.id))
      .limit(1);

    if (existing?.razorpay_order_id) {
      res.json({
        orderId: existing.razorpay_order_id,
        amount: existing.amount_paise,
        currency: 'INR',
        sessionPaymentId: existing.id,
      });
      return;
    }

    // No order yet (e.g. booking predates the pay-on-book flow) — create one now.
    // Price is the offering's, in paise; never trust an amount from the client.
    if (!session.offering_id) {
      res.status(400).json({ error: 'session_has_no_offering' });
      return;
    }
    const [offering] = await db
      .select({ price_inr: serviceOfferings.price_inr })
      .from(serviceOfferings)
      .where(eq(serviceOfferings.id, session.offering_id))
      .limit(1);
    if (!offering) {
      res.status(400).json({ error: 'offering_not_found' });
      return;
    }

    const result = await createSessionOrder(
      session.id,
      session.riser_id,
      session.lifter_id,
      offering.price_inr * 100,
    );
    res.status(201).json(result);
  }),
);

// POST /api/sessions/:id/verify-payment
// Called by the frontend right after the Razorpay checkout modal reports success. Verifies
// the HMAC signature and, if valid, applies the same payment-captured transition the
// Razorpay webhook applies (handlePaymentCaptured is idempotent on session_payments.status
// 'created', so this and the webhook can both fire without double-processing). This closes
// the gap where the booking-confirmed page had no signal that payment actually landed —
// the webhook remains the source of truth for cases where the client never calls this
// (tab closed mid-checkout, etc).
sessionsRouter.post(
  '/:id/verify-payment',
  asyncRoute(async (req, res) => {
    const clerkId = await verifiedClerkUserId(req);
    if (!clerkId) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }

    const db = getDb();
    const [caller] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.clerk_id, clerkId))
      .limit(1);

    if (!caller) {
      res.status(401).json({ error: 'user_not_found' });
      return;
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body as {
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    };

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      res.status(400).json({ error: 'missing_payment_fields' });
      return;
    }

    const [sp] = await db
      .select()
      .from(sessionPayments)
      .where(eq(sessionPayments.session_id, req.params['id'] as string))
      .limit(1);

    if (!sp) {
      res.status(404).json({ error: 'session_payment_not_found' });
      return;
    }

    if (sp.riser_id !== caller.id) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    // The order id the client is verifying must be the one we actually created for this
    // session — otherwise a signature valid for a *different* order could be replayed here.
    if (sp.razorpay_order_id !== razorpay_order_id) {
      res.status(400).json({ error: 'order_mismatch' });
      return;
    }

    const keySecret = config.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      res.status(500).json({ error: 'razorpay_not_configured' });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (expectedSig !== razorpay_signature) {
      res.status(400).json({ error: 'invalid_signature' });
      return;
    }

    await handlePaymentCaptured(razorpay_order_id, razorpay_payment_id);

    const [updated] = await db
      .select({ status: sessionPayments.status })
      .from(sessionPayments)
      .where(eq(sessionPayments.id, sp.id))
      .limit(1);

    businessLogger(req)?.info({
      event: 'session_payment.verified',
      userId: caller.id,
      sessionId: req.params['id'],
      sessionPaymentId: sp.id,
    });

    res.json({ ok: true, paymentStatus: updated?.status ?? 'paid' });
  }),
);

// POST /api/sessions/:id/report-issue — "Raise Dispute" in the UI.
// Raises a dispute for the session payment. Caller must be the riser. Only
// allowed while the session payment is still in escrow — 410 once that window
// has closed (payment already released, refunded, or otherwise resolved).
// Multipart: reason/description as fields, evidence (optional) as a file —
// same shape as POST /api/support-tickets.
sessionsRouter.post('/:id/report-issue', (req, res) => {
  disputeEvidenceUpload.single('evidence')(req, res, (uploadErr) => {
    void (async () => {
      if (uploadErr) {
        const code =
          uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
            ? 'file_too_large'
            : 'upload_failed';
        res.status(400).json({ error: code });
        return;
      }

      const clerkId = await verifiedClerkUserId(req);
      if (!clerkId) {
        res.status(401).json({ error: 'unauthorized' });
        return;
      }

      const db = getDb();
      const [caller] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.clerk_id, clerkId))
        .limit(1);

      if (!caller) {
        res.status(401).json({ error: 'user_not_found' });
        return;
      }

      const [sp] = await db
        .select()
        .from(sessionPayments)
        .where(eq(sessionPayments.session_id, req.params['id'] as string))
        .limit(1);

      if (!sp) {
        res.status(404).json({ error: 'session_payment_not_found' });
        return;
      }

      if (sp.riser_id !== caller.id) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }

      const parsed = reportIssueRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        sendValidationError(res, 'invalid_body', parsed.error.flatten());
        return;
      }

      try {
        const { disputeId } = await raiseDispute(
          sp.id,
          caller.id,
          parsed.data.reason,
          parsed.data.description,
          req.file ? { buffer: req.file.buffer, mimetype: req.file.mimetype } : null,
        );
        res.status(201).json({ disputeId });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'unknown';
        if (msg === 'dispute_not_allowed_outside_escrow') {
          res.status(410).json({ error: msg });
        } else if (err instanceof DisputeError) {
          res.status(400).json({ error: msg });
        } else {
          throw err;
        }
      }
    })().catch(() => {
      if (!res.headersSent) res.status(500).json({ error: 'internal_error' });
    });
  });
});

// GET /api/sessions/disputes/:disputeId/evidence-url — owner (the riser who
// raised it) or admin only; 404 for anyone else, to avoid confirming the
// dispute exists.
sessionsRouter.get(
  '/disputes/:disputeId/evidence-url',
  asyncRoute(async (req, res) => {
    const ctx = await authOr401(req, res);
    if (!ctx) return;

    try {
      const isAdmin = await checkIsAdmin(req);
      const url = await getDisputeEvidenceUrl(req.params['disputeId'] as string, ctx.userId, isAdmin);
      res.json({ url });
    } catch (err) {
      if (err instanceof DisputeError) {
        res.status(404).json({ error: err.code });
        return;
      }
      throw err;
    }
  }),
);