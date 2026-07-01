import { Router, type Request, type Response } from 'express';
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
  listSessionsQuerySchema,
  listSessionsResponseSchema,
  sessionViewSchema,
  sessionDetailSchema,
  declineResponseSchema,
  sessionRoomResponseSchema,
} from '../contracts/sessions';
import {
  bookSession,
  listSessions,
  getSessionForUser,
  transitionSession,
  declineSession,
  rescheduleSession,
  TierForbiddenError,
  SessionNotFoundError,
  SessionForbiddenError,
  InvalidTransitionError,
  SlotUnavailableError,
  WeeklyCapReachedError,
  AlreadyRequestedError,
  BookingValidationError,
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
  submitFeedback,
  getSessionFeedback,
  SubmissionWindowClosedError,
  AlreadyGaveFeedbackError,
} from '../services/feedback.service';
import {
  submitFeedbackRequestSchema,
  feedbackViewSchema,
  sessionFeedbackPairSchema,
} from '../contracts/feedback';

export const sessionsRouter = Router();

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
  if (err instanceof TierForbiddenError)    { res.status(403).json({ error: 'accelerate_required' }); return true; }
  if (err instanceof SessionNotFoundError)  { res.status(404).json({ error: 'session_not_found' }); return true; }
  if (err instanceof SessionForbiddenError) { res.status(403).json({ error: 'forbidden' }); return true; }
  if (err instanceof SlotUnavailableError)  { res.status(409).json({ error: 'slot_unavailable' }); return true; }
  if (err instanceof WeeklyCapReachedError) { res.status(409).json({ error: 'weekly_cap_reached' }); return true; }
  if (err instanceof AlreadyRequestedError) { res.status(409).json({ error: 'already_requested' }); return true; }
  if (err instanceof InvalidTransitionError){ res.status(409).json({ error: 'invalid_transition', message: err.message }); return true; }
  if (err instanceof BookingValidationError){ res.status(400).json({ error: err.message }); return true; }
  if (err instanceof SessionJoinWindowError) { res.status(403).json({ error: 'outside_join_window' }); return true; }
  if (err instanceof VideoServiceNotConfiguredError) { res.status(503).json({ error: 'video_not_configured' }); return true; }
  if (err instanceof VideoProviderError) { res.status(502).json({ error: 'video_provider_error', message: err.message }); return true; }
  if (err instanceof SubmissionWindowClosedError) { res.status(403).json({ error: 'submission_window_closed' }); return true; }
  if (err instanceof AlreadyGaveFeedbackError) { res.status(409).json({ error: 'already_gave_feedback' }); return true; }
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
    const session = await bookSession(ctx, parsed.data);
    businessLogger(req)?.info({ event: 'session.booked', userId: ctx.userId, sessionId: session.id });
    res.status(201).json(sessionViewSchema.parse(session));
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

// POST /api/sessions/:id/reschedule — Lifter proposes a new (validated) time.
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

// POST /api/sessions/:id/cancel — participant cancels; if a 100ms room exists,
// disable it before marking the Lyftrr session cancelled.
sessionsRouter.post('/:id/cancel', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const id = parseId(req, res);
  if (!id) return;

  try {
    const session = await cancelSessionAndDisableRoom(ctx, id);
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

  const parsed = submitFeedbackRequestSchema.safeParse(req.body ?? {});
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

  const parsed = submitFeedbackRequestSchema.safeParse(req.body ?? {});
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

// POST /api/sessions/:id/{start|complete} — state-machine transitions.
//
// start (→IN_PROGRESS) and complete (→COMPLETED) are PLACEHOLDERS: in production
// they'll be driven by 100ms video webhooks (peer_joined / session_ended) under
// P3-BE-04, not by a manual lifter call. They're exposed here only so the full
// state machine is testable today; expect them to become webhook/system-driven
// (or admin-only). accept/cancel are dedicated because they talk to 100ms.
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
