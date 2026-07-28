import { and, count, desc, eq, getTableColumns, gte, inArray, isNull, lt, ne, or } from 'drizzle-orm';
import { getDb } from '../db';
import {
  sessions,
  sessionPayments,
  serviceOfferings,
  users,
  profiles,
  verificationStatus,
  auditLogs,
  userSettings,
} from '../db/schema';
import type { SessionAgendaItem } from '../db/schema';
import { buildLifterTitle, computeBookable } from './connect-lifters.service';
import { getAvailability } from './availability.service';
import { planSlugSchema, type PlanSlug } from '../contracts/trajectory';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { sessionViewSchema } from '../contracts/sessions';
import type {
  SessionView,
  SessionDetail,
  SessionOrder,
  BookSessionResponse,
  AlternativeLifter,
  BookSessionRequest,
  RescheduleRequest,
  ListSessionsQuery,
  ListSessionsResponse,
} from '../contracts/sessions';
import { createSessionOrder } from './session-payment';
import { checkReferralConversion } from './referral.service';
import { terminateSessionRoomIfActive } from './video.service';
import { refreshReputationScore } from './reputation.service';

const ACTIVE_SESSION_STATUSES = ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS'] as const;
const DEFAULT_MAX_SESSIONS_PER_WEEK = 2;
const UNIQUE_VIOLATION = '23505'; // Postgres: double-booking guard tripped.

// ─── Typed errors (mapped to HTTP status in the route) ────────────────────────

export class TierForbiddenError extends Error { constructor() { super('accelerate_required'); } }
export class SessionNotFoundError extends Error { constructor() { super('session_not_found'); } }
export class SessionForbiddenError extends Error { constructor() { super('forbidden'); } }
export class InvalidTransitionError extends Error { constructor(msg = 'invalid_transition') { super(msg); } }
export class SlotUnavailableError extends Error { constructor() { super('slot_unavailable'); } }
export class WeeklyCapReachedError extends Error { constructor() { super('weekly_cap_reached'); } }
export class AlreadyRequestedError extends Error { constructor() { super('already_requested'); } }
export class BookingValidationError extends Error { constructor(msg: string) { super(msg); } }
export class PaymentRequiredError extends Error { constructor() { super('payment_required'); } }

// ─── State machine ────────────────────────────────────────────────────────────

type SessionStatus = (typeof sessions.$inferSelect)['status'];

// Generic transitions (accept/start/complete/cancel). decline + reschedule have
// extra behaviour and are handled in their own functions.
const TRANSITIONS: Record<string, {
  from: SessionStatus[];
  to: SessionStatus;
  actor: 'lifter' | 'participant';
  audit?: 'SESSION_ACCEPTED' | 'SESSION_COMPLETED' | 'SESSION_CANCELLED';
}> = {
  accept:   { from: ['PENDING'],                 to: 'ACCEPTED',    actor: 'lifter',      audit: 'SESSION_ACCEPTED' },
  start:    { from: ['ACCEPTED', 'SCHEDULED'],    to: 'IN_PROGRESS', actor: 'lifter' },
  complete: { from: ['IN_PROGRESS'],             to: 'COMPLETED',   actor: 'lifter',      audit: 'SESSION_COMPLETED' },
  cancel:   { from: ['PENDING', 'ACCEPTED', 'SCHEDULED'], to: 'CANCELLED', actor: 'participant', audit: 'SESSION_CANCELLED' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function toSessionView(row: typeof sessions.$inferSelect): SessionView {
  return sessionViewSchema.parse({
    id:           row.id,
    riser_id:     row.riser_id,
    lifter_id:    row.lifter_id,
    offering_id:  row.offering_id ?? null,
    status:       row.status,
    topic:        row.topic,
    topic_notes:  row.topic_notes ?? null,
    scheduled_at: row.scheduled_at ? row.scheduled_at.toISOString() : null,
    video_room_id: row.video_room_id ?? null,
    started_at:   row.started_at ? row.started_at.toISOString() : null,
    ended_at:     row.ended_at ? row.ended_at.toISOString() : null,
    created_at:   row.created_at.toISOString(),
    lifter_summary: row.lifter_summary ?? null,
    cancelled_by: row.cancelled_by ?? null,
    agenda:       row.agenda ?? null,
  });
}

function resolvePlan(ctx: TrajectoryAuthContext): PlanSlug {
  const parsed = planSlugSchema.safeParse(ctx.plan);
  return parsed.success ? parsed.data : 'discover';
}

/** Monday-anchored UTC week [start, endExclusive) containing the given instant. */
export function weekRangeUtc(d: Date): { start: Date; endExclusive: Date } {
  const dayIdx = (d.getUTCDay() + 6) % 7; // Monday = 0
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dayIdx));
  const endExclusive = new Date(start);
  endExclusive.setUTCDate(start.getUTCDate() + 7);
  return { start, endExclusive };
}

async function getWeeklyCap(lifterId: string): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ cap: userSettings.max_sessions_per_week })
    .from(userSettings)
    .where(eq(userSettings.user_id, lifterId))
    .limit(1);
  return row?.cap ?? DEFAULT_MAX_SESSIONS_PER_WEEK;
}

async function assertSlotBookable(
  lifterId: string,
  proposedTime: Date,
  durationMinutes: number,
  excludeSessionId?: string,
): Promise<void> {
  // proposedTime and the open slots are both true UTC instants, so the check is a
  // pure containment test — no timezone math in the booking path.
  const endTime = new Date(proposedTime.getTime() + durationMinutes * 60_000);

  // Fetch ±1 day around the instant so the relevant slots are present regardless of
  // how the lifter-local date lines up against UTC day boundaries.
  const from = new Date(proposedTime.getTime() - 86_400_000).toISOString().slice(0, 10);
  const to = new Date(proposedTime.getTime() + 86_400_000).toISOString().slice(0, 10);

  const avail = await getAvailability(lifterId, { from, to, excludeSessionId });
  const fits = (avail?.open_slots ?? []).some(
    (s) => new Date(s.start_utc) <= proposedTime && endTime <= new Date(s.end_utc),
  );
  if (!fits) throw new SlotUnavailableError();
}

async function assertUnderWeeklyCap(lifterId: string, proposedTime: Date): Promise<void> {
  const db = getDb();
  const { start, endExclusive } = weekRangeUtc(proposedTime);
  const [{ cnt }] = await db
    .select({ cnt: count() })
    .from(sessions)
    .where(
      and(
        eq(sessions.lifter_id, lifterId),
        inArray(sessions.status, [...ACTIVE_SESSION_STATUSES]),
        gte(sessions.scheduled_at, start),
        lt(sessions.scheduled_at, endExclusive),
      ),
    );
  if (cnt >= (await getWeeklyCap(lifterId))) throw new WeeklyCapReachedError();
}

async function writeAudit(
  actorUserId: string,
  action: 'SESSION_CREATED' | 'SESSION_ACCEPTED' | 'SESSION_COMPLETED' | 'SESSION_CANCELLED',
  sessionId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  const db = getDb();
  await db.insert(auditLogs).values({
    actor_user_id: actorUserId,
    action,
    entity_type: 'session',
    entity_id: sessionId,
    metadata,
  });
}

/**
 * Guard the accept path: a lifter can only accept a session once its payment has
 * been captured. A payment row still at `created` means the Riser hasn't paid yet.
 * Sessions with no payment row (legacy, pre-payments) are allowed through.
 */
export async function assertSessionPaid(sessionId: string): Promise<void> {
  const db = getDb();
  const [sp] = await db
    .select({ status: sessionPayments.status })
    .from(sessionPayments)
    .where(eq(sessionPayments.session_id, sessionId))
    .limit(1);
  if (sp && sp.status === 'created') throw new PaymentRequiredError();
}

function mapsUniqueViolation(err: unknown): boolean {
  const hasCode = (e: unknown): boolean =>
    typeof e === 'object' && e !== null && (e as { code?: string }).code === UNIQUE_VIOLATION;
  // Drizzle wraps the pg error in DrizzleQueryError; the real code is on `.cause`.
  return hasCode(err) || hasCode((err as { cause?: unknown })?.cause);
}

// ─── Read / list ──────────────────────────────────────────────────────────────

/** The id of the other party on a session, relative to the caller. */
function otherPartyId(row: typeof sessions.$inferSelect, callerId: string): string {
  return row.riser_id === callerId ? row.lifter_id : row.riser_id;
}

/** Batch-load display data (name + title) for a set of users. */
async function loadUserDisplay(
  userIds: string[],
): Promise<Map<string, { name: string; title: string }>> {
  const map = new Map<string, { name: string; title: string }>();
  if (userIds.length === 0) return map;

  const db = getDb();
  const rows = await db
    .select({
      id:      users.id,
      name:    users.name,
      role:    profiles.current_role,
      company: profiles.current_company,
    })
    .from(users)
    // leftJoin: an other party with a sparse/absent profile still resolves (title → '').
    .leftJoin(profiles, eq(profiles.user_id, users.id))
    .where(inArray(users.id, userIds));

  for (const r of rows) {
    map.set(r.id, { name: r.name, title: buildLifterTitle(r.role, r.company) });
  }
  return map;
}

/** Attach the caller-relative other party (riser sees lifter, lifter sees riser). */
function toDetailView(
  row: typeof sessions.$inferSelect,
  callerId: string,
  display: Map<string, { name: string; title: string }>,
  paymentStatus: SessionDetail['payment_status'],
  durationMinutes: number | null,
  offeringCategory: string | null,
): SessionDetail {
  const otherId = otherPartyId(row, callerId);
  const info = display.get(otherId);
  return {
    ...toSessionView(row),
    other_party: {
      user_id: otherId,
      role:    row.riser_id === callerId ? 'lifter' : 'riser',
      name:    info?.name ?? '',
      title:   info?.title ?? '',
    },
    payment_status: paymentStatus,
    duration_minutes: durationMinutes,
    offering_category: offeringCategory,
  };
}

/**
 * The caller's own sessions (rows where they are the riser or the lifter),
 * optionally narrowed by status and by which side they're on. Newest first,
 * paginated. Each row carries the caller-relative other party's name + title.
 */
export async function listSessions(
  ctx: TrajectoryAuthContext,
  query: ListSessionsQuery,
): Promise<ListSessionsResponse> {
  const db = getDb();

  const sideFilter =
    query.role === 'riser'
      ? eq(sessions.riser_id, ctx.userId)
      : query.role === 'lifter'
        ? eq(sessions.lifter_id, ctx.userId)
        : or(eq(sessions.riser_id, ctx.userId), eq(sessions.lifter_id, ctx.userId));

  // Hide unpaid, non-pending sessions from the lifter: once accepted, a session
  // is expected to be backed by a real payment, so an unpaid ACCEPTED/SCHEDULED
  // row (shouldn't normally happen) stays hidden defensively. A still-PENDING
  // request IS shown to the lifter even while unpaid — payment_status lets the
  // UI say "payment processing" and disable Accept (which the backend also
  // enforces independently via assertSessionPaid) without hiding the request
  // entirely, so the Lifter isn't left with no signal that a Riser is trying to
  // book them. The Riser always sees their own unpaid sessions so they can
  // retry Checkout. Sessions with no payment row (legacy, pre-payments) are
  // always visible. Payment truth lives in session_payments, not sessions.status.
  const paymentVisible = or(
    ne(sessions.lifter_id, ctx.userId),        // caller is the riser here → always show
    isNull(sessionPayments.status),            // no payment row (legacy) → show
    ne(sessionPayments.status, 'created'),     // paid or beyond → show
    eq(sessions.status, 'PENDING'),            // still awaiting the lifter's decision → show regardless
  );

  const where = and(
    sideFilter,
    query.status?.length ? inArray(sessions.status, query.status) : undefined,
    paymentVisible,
  );

  const [{ total }] = await db
    .select({ total: count() })
    .from(sessions)
    .leftJoin(sessionPayments, eq(sessionPayments.session_id, sessions.id))
    .where(where);

  const rows = await db
    .select({
      ...getTableColumns(sessions),
      payment_status: sessionPayments.status,
      duration_minutes: serviceOfferings.duration_minutes,
      offering_category: serviceOfferings.category,
    })
    .from(sessions)
    .leftJoin(sessionPayments, eq(sessionPayments.session_id, sessions.id))
    .leftJoin(serviceOfferings, eq(serviceOfferings.id, sessions.offering_id))
    .where(where)
    .orderBy(desc(sessions.created_at))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  const display = await loadUserDisplay([...new Set(rows.map((r) => otherPartyId(r, ctx.userId)))]);
  return {
    sessions: rows.map((r) =>
      toDetailView(r, ctx.userId, display, r.payment_status ?? null, r.duration_minutes ?? null, r.offering_category ?? null),
    ),
    total,
    page: query.page,
    limit: query.limit,
    total_pages: Math.ceil(total / query.limit),
  };
}

/** A single session the caller participates in (riser or lifter). 404 / 403 otherwise. */
export async function getSessionForUser(
  ctx: TrajectoryAuthContext,
  sessionId: string,
): Promise<SessionDetail> {
  const row = await loadSessionForActor(sessionId, ctx, 'participant');
  const display = await loadUserDisplay([otherPartyId(row, ctx.userId)]);
  const db = getDb();
  const [payment] = await db
    .select({ status: sessionPayments.status })
    .from(sessionPayments)
    .where(eq(sessionPayments.session_id, sessionId))
    .limit(1);
  const offering = row.offering_id
    ? (
        await db
          .select({ duration: serviceOfferings.duration_minutes, category: serviceOfferings.category })
          .from(serviceOfferings)
          .where(eq(serviceOfferings.id, row.offering_id))
          .limit(1)
      )[0]
    : undefined;
  return toDetailView(
    row,
    ctx.userId,
    display,
    payment?.status ?? null,
    offering?.duration ?? null,
    offering?.category ?? null,
  );
}

// ─── Booking ──────────────────────────────────────────────────────────────────

export async function bookSession(
  ctx: TrajectoryAuthContext,
  input: BookSessionRequest,
): Promise<BookSessionResponse> {
  if (!computeBookable(resolvePlan(ctx))) throw new TierForbiddenError();

  const db = getDb();
  const [offering] = await db
    .select({
      id:             serviceOfferings.id,
      lifterId:       serviceOfferings.lifter_id,
      title:          serviceOfferings.title,
      duration:       serviceOfferings.duration_minutes,
      priceInr:       serviceOfferings.price_inr,
      isActive:       serviceOfferings.is_active,
      approvalStatus: serviceOfferings.approval_status,
    })
    .from(serviceOfferings)
    .where(eq(serviceOfferings.id, input.offering_id))
    .limit(1);

  // Not admin-approved offerings must be unbookable even if someone has the id directly
  // (e.g. a stale link from before rejection) — not just absent from browse/search results.
  if (!offering || !offering.isActive || offering.approvalStatus !== 'approved') {
    throw new BookingValidationError('offering_not_found');
  }
  if (offering.lifterId === ctx.userId) throw new BookingValidationError('cannot_book_self');

  const proposedTime = new Date(input.proposed_time);
  const todayStr = new Date().toISOString().slice(0, 10);
  if (proposedTime.toISOString().slice(0, 10) < todayStr) {
    throw new BookingValidationError('proposed_time_in_past');
  }

  await assertSlotBookable(offering.lifterId, proposedTime, offering.duration);
  await assertUnderWeeklyCap(offering.lifterId, proposedTime);

  // Reject a duplicate live request from the same Riser for this Lifter+time
  // (e.g. an accidental double-click). The unique index is the race-proof backstop.
  const [dupe] = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.riser_id, ctx.userId),
        eq(sessions.lifter_id, offering.lifterId),
        eq(sessions.scheduled_at, proposedTime),
        inArray(sessions.status, ['PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS']),
      ),
    )
    .limit(1);
  if (dupe) throw new AlreadyRequestedError();

  let row: typeof sessions.$inferSelect;
  try {
    [row] = await db
      .insert(sessions)
      .values({
        riser_id:     ctx.userId,
        lifter_id:    offering.lifterId,
        offering_id:  offering.id,
        status:       'PENDING',
        topic:        offering.title,
        topic_notes:  input.topic_notes ?? null,
        scheduled_at: proposedTime,
      })
      .returning();
  } catch (err) {
    if (mapsUniqueViolation(err)) throw new AlreadyRequestedError(); // lost the race
    throw err;
  }

  await writeAudit(ctx.userId, 'SESSION_CREATED', row.id, { offering_id: offering.id });

  // Create the Razorpay order for this booking. Amount is the offering's price in
  // paise — derived server-side, never taken from the client. If order creation
  // fails, roll back the just-inserted session so we don't leave an orphan with no
  // way to pay (nothing external has observed it yet, so a hard delete is safe).
  let payment: SessionOrder;
  try {
    payment = await createSessionOrder(
      row.id,
      row.riser_id,
      row.lifter_id,
      offering.priceInr * 100,
    );
  } catch (err) {
    await db.delete(sessions).where(eq(sessions.id, row.id));
    throw err;
  }

  return { ...toSessionView(row), payment };
}

// ─── Generic transition (accept / start / complete / cancel) ──────────────────

async function loadSessionForActor(
  sessionId: string,
  ctx: TrajectoryAuthContext,
  actor: 'lifter' | 'participant',
): Promise<typeof sessions.$inferSelect> {
  const db = getDb();
  const [row] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!row) throw new SessionNotFoundError();

  const allowed = actor === 'lifter'
    ? row.lifter_id === ctx.userId
    : row.lifter_id === ctx.userId || row.riser_id === ctx.userId;
  if (!allowed) throw new SessionForbiddenError();
  return row;
}

export async function transitionSession(
  action: keyof typeof TRANSITIONS,
  sessionId: string,
  ctx: TrajectoryAuthContext,
): Promise<SessionView> {
  const rule = TRANSITIONS[action];
  const row = await loadSessionForActor(sessionId, ctx, rule.actor);
  if (!rule.from.includes(row.status)) {
    throw new InvalidTransitionError(`cannot ${action} from ${row.status}`);
  }

  const db = getDb();
  let updated: typeof sessions.$inferSelect;
  try {
    [updated] = await db
      .update(sessions)
      .set({ status: rule.to })
      .where(eq(sessions.id, sessionId))
      .returning();
  } catch (err) {
    if (mapsUniqueViolation(err)) throw new SlotUnavailableError(); // double-booked at this instant
    throw err;
  }

  if (rule.audit) await writeAudit(ctx.userId, rule.audit, sessionId, { action, from: row.status, to: rule.to });

  // Referral "first_session" conversion — never let this affect the session
  // transition itself if it fails (a referral bug must not break a real session).
  if (action === 'complete') {
    checkReferralConversion(updated.riser_id).catch((err) => {
      console.error('[sessions.service] referral conversion check failed', err);
    });

    // The reactive session_ended webhook path already ends the 100ms room
    // itself (video.service.ts); this manual completion path doesn't otherwise
    // touch 100ms at all, so the room could be left live. Fire-and-forget —
    // a 100ms API failure must not block the Lifter's completion action.
    terminateSessionRoomIfActive(sessionId).catch((err) => {
      console.error('[sessions.service] failed to terminate 100ms room on completion', err);
    });

    // Crossing min_sessions_for_score doesn't require a feedback/reliability
    // event of its own — refresh both sides so a cached score reflects a
    // newly-eligible session count even on an uneventful, on-time session.
    refreshReputationScore(updated.riser_id, 'riser').catch((err) => {
      console.error('[sessions.service] failed to refresh riser reputation on completion', err);
    });
    refreshReputationScore(updated.lifter_id, 'lifter').catch((err) => {
      console.error('[sessions.service] failed to refresh lifter reputation on completion', err);
    });
  }

  return toSessionView(updated);
}

/**
 * Lifter writes/edits their manual session recap — shown to the Riser on
 * Session Completed in place of an AI-generated summary (no AI pipeline for
 * this exists yet, see P3-AI-01.1). Only on COMPLETED sessions; re-callable
 * any number of times (edit, not one-shot) since there's no submission
 * window like feedback has.
 */
export async function updateSessionSummary(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  summary: string,
): Promise<SessionView> {
  const row = await loadSessionForActor(sessionId, ctx, 'lifter');
  if (row.status !== 'COMPLETED') {
    throw new InvalidTransitionError(`cannot add a summary while ${row.status}`);
  }

  const db = getDb();
  const [updated] = await db
    .update(sessions)
    .set({ lifter_summary: summary })
    .where(eq(sessions.id, sessionId))
    .returning();

  return toSessionView(updated!);
}

const AGENDA_EDITABLE_STATUSES: SessionStatus[] = ['PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS'];

/**
 * Lifter sets/edits the session-specific agenda shown on the Live Session
 * screen. Editable any time before the session reaches a terminal state —
 * re-callable any number of times, not a one-shot submission.
 */
export async function updateSessionAgenda(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  agenda: SessionAgendaItem[],
): Promise<SessionView> {
  const row = await loadSessionForActor(sessionId, ctx, 'lifter');
  if (!AGENDA_EDITABLE_STATUSES.includes(row.status)) {
    throw new InvalidTransitionError(`cannot edit the agenda while ${row.status}`);
  }

  const db = getDb();
  const [updated] = await db
    .update(sessions)
    .set({ agenda })
    .where(eq(sessions.id, sessionId))
    .returning();

  return toSessionView(updated!);
}

// ─── Decline (lifter) → cancel + alternative match suggestions ────────────────

export async function declineSession(
  ctx: TrajectoryAuthContext,
  sessionId: string,
): Promise<{ session: SessionView; alternatives: AlternativeLifter[] }> {
  const row = await loadSessionForActor(sessionId, ctx, 'lifter');
  if (!['PENDING', 'ACCEPTED', 'SCHEDULED'].includes(row.status)) {
    throw new InvalidTransitionError(`cannot decline from ${row.status}`);
  }

  const db = getDb();
  const [updated] = await db
    .update(sessions)
    .set({ status: 'CANCELLED', cancelled_by: ctx.userId })
    .where(eq(sessions.id, sessionId))
    .returning();

  await writeAudit(ctx.userId, 'SESSION_CANCELLED', sessionId, { reason: 'declined' });
  const alternatives = await findAlternativeLifters(row.lifter_id, row.offering_id);
  return { session: toSessionView(updated), alternatives };
}

/** Other approved Lifters offering the same category — so a declined Riser isn't stuck. */
export async function findAlternativeLifters(
  declinedLifterId: string,
  offeringId: string | null,
  limit = 3,
): Promise<AlternativeLifter[]> {
  const db = getDb();

  let category: string | null = null;
  if (offeringId) {
    const [off] = await db
      .select({ category: serviceOfferings.category })
      .from(serviceOfferings)
      .where(eq(serviceOfferings.id, offeringId))
      .limit(1);
    category = off?.category ?? null;
  }

  const rows = await db
    .selectDistinct({
      id:      users.id,
      name:    users.name,
      role:    profiles.current_role,
      company: profiles.current_company,
    })
    .from(serviceOfferings)
    .innerJoin(users, eq(users.id, serviceOfferings.lifter_id))
    // leftJoin: a verified Lifter with offerings is suggestible even if their
    // profile is sparse (title just degrades to empty).
    .leftJoin(profiles, eq(profiles.user_id, users.id))
    .innerJoin(
      verificationStatus,
      and(eq(verificationStatus.user_id, users.id), eq(verificationStatus.status, 'approved')),
    )
    .where(
      and(
        eq(serviceOfferings.is_active, true),
        eq(serviceOfferings.approval_status, 'approved'),
        ne(serviceOfferings.lifter_id, declinedLifterId),
        category ? eq(serviceOfferings.category, category as never) : undefined,
      ),
    )
    .limit(limit);

  return rows.map((r) => ({
    lifter_id: r.id,
    name:      r.name,
    title:     buildLifterTitle(r.role, r.company),
  }));
}

// ─── Reschedule (lifter) → new validated time, re-confirmed ───────────────────

export async function rescheduleSession(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  input: RescheduleRequest,
): Promise<SessionView> {
  const row = await loadSessionForActor(sessionId, ctx, 'lifter');
  if (!['PENDING', 'ACCEPTED', 'SCHEDULED'].includes(row.status)) {
    throw new InvalidTransitionError(`cannot reschedule from ${row.status}`);
  }

  const db = getDb();
  const [offering] = row.offering_id
    ? await db
        .select({ duration: serviceOfferings.duration_minutes })
        .from(serviceOfferings)
        .where(eq(serviceOfferings.id, row.offering_id))
        .limit(1)
    : [{ duration: 60 }];

  const proposedTime = new Date(input.proposed_time);
  // Exclude this session from the open-slot check so it can move (incl. overlap of its own old slot).
  await assertSlotBookable(row.lifter_id, proposedTime, offering?.duration ?? 60, sessionId);

  let updated: typeof sessions.$inferSelect;
  try {
    [updated] = await db
      .update(sessions)
      .set({ status: 'ACCEPTED', scheduled_at: proposedTime })
      .where(eq(sessions.id, sessionId))
      .returning();
  } catch (err) {
    if (mapsUniqueViolation(err)) throw new SlotUnavailableError();
    throw err;
  }

  await writeAudit(ctx.userId, 'SESSION_ACCEPTED', sessionId, { action: 'reschedule', scheduled_at: proposedTime.toISOString() });
  return toSessionView(updated);
}
