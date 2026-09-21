import { z } from 'zod';
import { SESSION_TOPIC_NOTES_MAX_LENGTH } from '@lyftrr/constants';

// Stored enum (kept as-is). Ticket vocabulary maps onto it:
//   CONFIRMED → ACCEPTED, IN_SESSION → IN_PROGRESS.
export const SESSION_STATUSES = [
  'PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS',
  'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW',
  'PENDING_RESCHEDULE_CONFIRMATION',
] as const;

export const bookSessionRequestSchema = z
  .object({
    offering_id:  z.string().uuid(),
    proposed_time: z.string().datetime(),       // ISO-8601, e.g. 2026-07-06T09:00:00Z
    topic_notes:  z.string().trim().max(SESSION_TOPIC_NOTES_MAX_LENGTH).optional(),
  })
  .strict();

export const rescheduleRequestSchema = z
  .object({
    proposed_time: z.string().datetime(),
  })
  .strict();

// POST /api/sessions/:id/respond-to-reschedule — Riser-only. Accepts or rejects
// the Lifter's proposed alternative time (set via /reschedule).
export const respondToRescheduleRequestSchema = z
  .object({
    action: z.enum(['accept', 'reject']),
  })
  .strict();

// POST /api/sessions/:id/cancel body — reason is optional so existing callers
// that send no body keep working unchanged.
export const cancelSessionRequestSchema = z
  .object({
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();

export const sessionAgendaItemSchema = z.object({
  label: z.string().trim().min(1).max(200),
  duration_minutes: z.number().int().positive().max(180),
});

// PATCH /api/sessions/:id/agenda — Lifter-only, up to 10 ordered items.
export const updateSessionAgendaRequestSchema = z
  .object({
    agenda: z.array(sessionAgendaItemSchema).max(10),
  })
  .strict();

// GET /api/sessions filters. `status` accepts repeated (?status=A&status=B) or
// comma-separated (?status=A,B) values; `role` narrows to the side the caller is
// on; `page`/`limit` paginate (newest first).
export const listSessionsQuerySchema = z.object({
  status: z
    .preprocess(
      (v) =>
        v === undefined
          ? undefined
          : (Array.isArray(v) ? v : [v]).flatMap((s) => String(s).split(',')).filter(Boolean),
      z.array(z.enum(SESSION_STATUSES)).optional(),
    ),
  role:  z.enum(['riser', 'lifter']).optional(),
  page:  z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const sessionViewSchema = z.object({
  id:           z.string().uuid(),
  riser_id:     z.string().uuid(),
  lifter_id:    z.string().uuid(),
  offering_id:  z.string().uuid().nullable(),
  status:       z.enum(SESSION_STATUSES),
  topic:        z.string(),
  topic_notes:  z.string().nullable(),
  scheduled_at: z.string().nullable(),          // ISO
  // Set while status = PENDING; the Lifter must act before this instant or the
  // session-response-expiry sweep auto-expires the request. Null once responded.
  response_deadline: z.string().nullable(),
  // The proposing party's new time while status = PENDING_RESCHEDULE_CONFIRMATION —
  // distinct from scheduled_at (the original time). Null outside that state.
  proposed_alternative_at: z.string().nullable(),
  // Who proposed the pending reschedule (riser_id or lifter_id) — null outside
  // PENDING_RESCHEDULE_CONFIRMATION. Tells the UI whether the current viewer
  // should see "respond" or "waiting for the other party" controls.
  reschedule_proposed_by: z.string().uuid().nullable(),
  video_room_id: z.string().nullable(),
  started_at:   z.string().nullable(),
  ended_at:     z.string().nullable(),
  created_at:   z.string(),
  // Manual, Lifter-authored recap shown to the Riser on Session Completed —
  // the product's chosen substitute for an AI-generated summary (P3-AI-01.1
  // doesn't exist), not a stopgap for it.
  lifter_summary: z.string().nullable(),
  // Raw actor id, null until CANCELLED. "Was it the lifter" is derived by
  // comparing to lifter_id — never a separately-stored role that could drift.
  cancelled_by: z.string().uuid().nullable(),
  // Free-text reason given at cancel time — null if the canceller didn't give
  // one (optional field) or the session was never cancelled.
  cancellation_reason: z.string().nullable(),
  // Ordered, Lifter-authored agenda for this session — null/empty means the
  // Lifter hasn't set one yet, not a fabricated default.
  agenda: z.array(sessionAgendaItemSchema).nullable(),
});

// PATCH /api/sessions/:id/summary — Lifter-only, COMPLETED sessions only.
export const updateSessionSummaryRequestSchema = z
  .object({
    summary: z.string().trim().min(1).max(4000),
  })
  .strict();

// The other party relative to the caller: a riser sees the lifter, a lifter
// sees the riser. `role` is that party's side, so a "both" user's mixed list is
// self-describing. Name + title only — no other PII.
export const sessionOtherPartySchema = z.object({
  user_id: z.string().uuid(),
  role:    z.enum(['riser', 'lifter']),
  name:    z.string(),
  title:   z.string(),
});

export const SESSION_PAYMENT_STATUSES = [
  'created', 'paid', 'in_escrow', 'released', 'disputed', 'refunded', 'payout_reversed', 'failed',
] as const;

// Mirrors lifterPayoutStatusEnum (db/schema/enums.ts) — kept as a plain string
// union here rather than importing the DB enum, matching SESSION_PAYMENT_STATUSES.
export const LIFTER_PAYOUT_STATUSES = [
  'queued', 'processing', 'processed', 'failed', 'reversed', 'manual',
] as const;

// Read-endpoint view: a session enriched with the caller-relative other party.
// `payment_status` is null for legacy sessions with no session_payments row —
// lets the Lifter UI show "payment processing" and gate Accept without a second call.
export const sessionDetailSchema = sessionViewSchema.extend({
  other_party: sessionOtherPartySchema,
  payment_status: z.enum(SESSION_PAYMENT_STATUSES).nullable(),
  // From the booked offering — null for legacy sessions with no offering_id.
  // Lets the Live Session screen show elapsed/total (e.g. "20:24 / 60:00").
  duration_minutes: z.number().int().positive().nullable(),
  // From the booked offering — lets a declined session's recovery UI link to
  // Connect pre-filtered to the same category, instead of a bare browse.
  offering_category: z.string().nullable(),
  // From the booked offering, in whole rupees — null for legacy sessions with
  // no offering_id.
  price_inr: z.number().int().positive().nullable(),
  // Real payment/refund state — no fabricated step-by-step timeline (that level
  // of history isn't tracked anywhere yet). Null whenever no session_payments
  // row exists (legacy session, or payment never created).
  escrow_release_at: z.string().nullable(),
  payment_updated_at: z.string().nullable(),
  // Null unless a payout has actually been queued for this session's payment.
  lifter_payout_status: z.enum(LIFTER_PAYOUT_STATUSES).nullable(),
  // Real per-session payout breakdown (gross/platform fee/lifter net), set once
  // at order creation — not only once actually paid out. Null only when no
  // session_payments row exists. Callers should gate display of these (e.g. a
  // "Payout Details" section) on the session actually being COMPLETED, since
  // the numbers exist earlier too but money hasn't moved yet.
  amount_paise: z.number().int().nonnegative().nullable(),
  platform_fee_paise: z.number().int().nonnegative().nullable(),
  lifter_payout_paise: z.number().int().nonnegative().nullable(),
  // Whether the caller (not the other party) has already left feedback on this
  // session — real signal from session_feedback, not inferred from status.
  // Lets the sessions list show "Review Submitted" correctly across reloads
  // instead of forgetting the moment the page remounts.
  has_submitted_feedback: z.boolean(),
});

// Razorpay order details returned alongside a freshly-booked session, so the
// client can open Checkout immediately. `amount` is in paise. camelCase mirrors
// the /create-order endpoint the frontend already consumes.
export const sessionOrderSchema = z.object({
  orderId:          z.string(),
  amount:           z.number().int().positive(),
  currency:         z.string(),
  sessionPaymentId: z.string().uuid(),
});

// POST /api/sessions/book response: the session plus its payment order.
export const bookSessionResponseSchema = sessionViewSchema.extend({
  payment: sessionOrderSchema,
});

// Paginated envelope for GET /api/sessions (mirrors the connect list shape).
export const listSessionsResponseSchema = z.object({
  sessions:    z.array(sessionDetailSchema),
  total:       z.number().int().nonnegative(),
  page:        z.number().int().min(1),
  limit:       z.number().int().min(1),
  total_pages: z.number().int().nonnegative(),
});

export const alternativeLifterSchema = z.object({
  lifter_id: z.string().uuid(),
  name:      z.string(),
  title:     z.string(),
});

export const declineResponseSchema = z.object({
  session:      sessionViewSchema,
  alternatives: z.array(alternativeLifterSchema),
});

export const sessionRoomResponseSchema = z.object({
  session_id:     z.string().uuid(),
  room_id:        z.string(),
  role:           z.enum(['lifter', 'riser']),
  auth_token:     z.string(),
  can_join_from:  z.string(),
  can_join_until: z.string(),
  // Whether 100ms will actually record this room (account/template config) —
  // lets the UI show a real recording indicator instead of a hardcoded claim.
  recording_enabled: z.boolean(),
});

export type BookSessionRequest  = z.infer<typeof bookSessionRequestSchema>;
export type RescheduleRequest   = z.infer<typeof rescheduleRequestSchema>;
export type RespondToRescheduleRequest = z.infer<typeof respondToRescheduleRequestSchema>;
export type CancelSessionRequest = z.infer<typeof cancelSessionRequestSchema>;
export type ListSessionsQuery   = z.infer<typeof listSessionsQuerySchema>;
export type SessionView         = z.infer<typeof sessionViewSchema>;
export type SessionOtherParty   = z.infer<typeof sessionOtherPartySchema>;
export type SessionDetail       = z.infer<typeof sessionDetailSchema>;
export type SessionOrder        = z.infer<typeof sessionOrderSchema>;
export type BookSessionResponse = z.infer<typeof bookSessionResponseSchema>;
export type ListSessionsResponse = z.infer<typeof listSessionsResponseSchema>;
export type AlternativeLifter   = z.infer<typeof alternativeLifterSchema>;
export type DeclineResponse     = z.infer<typeof declineResponseSchema>;
export type SessionRoomResponse = z.infer<typeof sessionRoomResponseSchema>;
export type UpdateSessionSummaryRequest = z.infer<typeof updateSessionSummaryRequestSchema>;
