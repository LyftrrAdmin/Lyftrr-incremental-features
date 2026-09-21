import { and, asc, count, desc, eq, getTableColumns, gte, inArray, isNull, lt, ne, or, sql, sum } from 'drizzle-orm';
import { getDb } from '../db';
import {
  sessions,
  sessionPayments,
  sessionFeedback,
  lifterPayouts,
  serviceOfferings,
  users,
  profiles,
  verificationStatus,
  auditLogs,
  userSettings,
  careerTrajectories,
  trajectoryMilestones,
} from '../db/schema';
import type { SessionAgendaItem } from '../db/schema';
import { buildLifterTitle } from './connect-lifters.service';
import { getAvailability } from './availability.service';
import { canBookAnotherSession, hasFeature } from '../lib/plan-features';
import { NON_TERMINAL_SESSION_STATUSES } from './admin-metrics.service';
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
import { createSessionOrder, refundSessionPayment, handleSessionCompleted } from './session-payment';
import { checkReferralConversion } from './referral.service';
import { terminateSessionRoomIfActive, ensureVideoRoom } from './video.service';
import { refreshReputationScore } from './reputation.service';
import { scoredMatchForLifter } from './lifter-match.service';
import { loadAverageRating } from './reputation.service';
import { config } from '../config';
import { dispatchNotification } from './notification-dispatch.service';
import { aggregateTrajectoryStats } from './trajectory-stats';
import { notifyBookingRequested, notifyRescheduleConfirmed, notifyFeedbackRequested } from './session-lifecycle-notifications';
import { scheduleSessionReminders, cancelSessionReminders } from '../workers/session-reminder.queue';

const ACTIVE_SESSION_STATUSES = ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS'] as const;
const DEFAULT_MAX_SESSIONS_PER_WEEK = 2;
const UNIQUE_VIOLATION = '23505'; // Postgres: double-booking guard tripped.

// ─── Typed errors (mapped to HTTP status in the route) ────────────────────────

// General "your plan can't book at all" error (Discover) — see
// SessionQuotaReachedError below for "your plan can book, but you're out of
// quota this month" (Rise's real, distinct case).
export class TierForbiddenError extends Error { constructor() { super('plan_upgrade_required'); } }
/** Plan allows booking in general, but this Riser has used their monthly
 * quota (`plans.session_limit`) already — distinct from TierForbiddenError,
 * which means the plan can't book at all. Matches specs/006-ai-payments-
 * gamification/spec.md's documented UX ("upgrade to Rise for 5 sessions"). */
export class SessionQuotaReachedError extends Error { constructor() { super('session_quota_reached'); } }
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
    response_deadline: row.response_deadline ? row.response_deadline.toISOString() : null,
    proposed_alternative_at: row.proposed_alternative_at ? row.proposed_alternative_at.toISOString() : null,
    reschedule_proposed_by: row.reschedule_proposed_by ?? null,
    video_room_id: row.video_room_id ?? null,
    started_at:   row.started_at ? row.started_at.toISOString() : null,
    ended_at:     row.ended_at ? row.ended_at.toISOString() : null,
    created_at:   row.created_at.toISOString(),
    lifter_summary: row.lifter_summary ?? null,
    cancelled_by: row.cancelled_by ?? null,
    cancellation_reason: row.cancellation_reason ?? null,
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
  action:
    | 'SESSION_CREATED'
    | 'SESSION_ACCEPTED'
    | 'SESSION_COMPLETED'
    | 'SESSION_CANCELLED'
    | 'SESSION_RESCHEDULE_PROPOSED'
    | 'SESSION_RESCHEDULE_CONFIRMED'
    | 'SESSION_RESCHEDULE_REJECTED'
    | 'SESSION_EXPIRED',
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

/** Real payment/payout state to attach to a session's detail view — no
 * fabricated step-by-step refund timeline, just the actual current status and
 * the real timestamps we do track. */
interface SessionDetailExtras {
  paymentStatus: SessionDetail['payment_status'];
  durationMinutes: number | null;
  offeringCategory: string | null;
  escrowReleaseAt: string | null;
  paymentUpdatedAt: string | null;
  lifterPayoutStatus: SessionDetail['lifter_payout_status'];
  /** From the booked offering — null for legacy sessions with no offering_id. */
  priceInr: number | null;
  // Real per-session payout breakdown, set once at order creation (not only
  // once paid out) — null only when no session_payments row exists at all.
  // Callers gate display on session.status === 'COMPLETED' (or similar)
  // themselves; these numbers exist earlier too (e.g. a still-PENDING
  // session), they just shouldn't be shown as if money had already moved.
  amountPaise: number | null;
  platformFeePaise: number | null;
  lifterPayoutPaise: number | null;
  /** Whether the caller has already submitted their own feedback for this
   * session — real session_feedback lookup, not inferred from status. */
  hasSubmittedFeedback: boolean;
}

/** Attach the caller-relative other party (riser sees lifter, lifter sees riser). */
function toDetailView(
  row: typeof sessions.$inferSelect,
  callerId: string,
  display: Map<string, { name: string; title: string }>,
  extras: SessionDetailExtras,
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
    payment_status: extras.paymentStatus,
    duration_minutes: extras.durationMinutes,
    offering_category: extras.offeringCategory,
    escrow_release_at: extras.escrowReleaseAt,
    payment_updated_at: extras.paymentUpdatedAt,
    lifter_payout_status: extras.lifterPayoutStatus,
    price_inr: extras.priceInr,
    amount_paise: extras.amountPaise,
    platform_fee_paise: extras.platformFeePaise,
    lifter_payout_paise: extras.lifterPayoutPaise,
    has_submitted_feedback: extras.hasSubmittedFeedback,
  };
}

// Mirrors MySessionsPage.tsx's Upcoming tab (TAB_STATUSES.Upcoming) — a query
// scoped to any of these is "what's coming up", read soonest-first. A query
// scoped to only terminal statuses (Completed/Cancelled tabs) is a history
// list, read most-recent-first instead — see the orderBy below.
const UPCOMING_LIKE_STATUSES = new Set([
  'PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RESCHEDULE_CONFIRMATION',
]);

/**
 * The caller's own sessions (rows where they are the riser or the lifter),
 * optionally narrowed by status and by which side they're on. Ordered by the
 * session's own slot time (scheduled_at) rather than booking order, so
 * same-day/adjacent sessions land next to each other: soonest-first for a
 * still-live status filter (Upcoming), most-recent-first for a terminal one
 * (Completed/Cancelled) or no filter at all. Paginated. Each row carries the
 * caller-relative other party's name + title.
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

  const sortSoonestFirst = query.status?.some((s) => UPCOMING_LIKE_STATUSES.has(s)) ?? false;

  const [{ total }] = await db
    .select({ total: count() })
    .from(sessions)
    .leftJoin(sessionPayments, eq(sessionPayments.session_id, sessions.id))
    .where(where);

  const rows = await db
    .select({
      // duration_minutes intentionally NOT re-selected from serviceOfferings
      // here — getTableColumns(sessions) below already provides the session's
      // own real column (set at booking time), which must win over the
      // offering's current value (the offering can be edited or deleted
      // after booking; see sessions.ts's column comment).
      ...getTableColumns(sessions),
      payment_status: sessionPayments.status,
      offering_category: serviceOfferings.category,
      price_inr: serviceOfferings.price_inr,
      escrow_release_at: sessionPayments.escrow_release_at,
      payment_updated_at: sessionPayments.updated_at,
      lifter_payout_status: lifterPayouts.status,
      amount_paise: sessionPayments.amount_paise,
      platform_fee_paise: sessionPayments.platform_fee_paise,
      lifter_payout_paise: sessionPayments.lifter_payout_paise,
    })
    .from(sessions)
    .leftJoin(sessionPayments, eq(sessionPayments.session_id, sessions.id))
    .leftJoin(serviceOfferings, eq(serviceOfferings.id, sessions.offering_id))
    .leftJoin(lifterPayouts, eq(lifterPayouts.session_payment_id, sessionPayments.id))
    .where(where)
    .orderBy(sortSoonestFirst ? asc(sessions.scheduled_at) : desc(sessions.scheduled_at))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  const display = await loadUserDisplay([...new Set(rows.map((r) => otherPartyId(r, ctx.userId)))]);

  // Batched, not per-row: which of this page's sessions the caller has already
  // left feedback on — the real signal the "Add Review" / "Review Submitted"
  // button needs, instead of the frontend's own page-lifetime memory of it.
  const feedbackGivenSessionIds = rows.length
    ? new Set(
        (
          await db
            .select({ session_id: sessionFeedback.session_id })
            .from(sessionFeedback)
            .where(
              and(
                eq(sessionFeedback.author_id, ctx.userId),
                inArray(sessionFeedback.session_id, rows.map((r) => r.id)),
              ),
            )
        ).map((f) => f.session_id),
      )
    : new Set<string>();

  return {
    sessions: rows.map((r) =>
      toDetailView(r, ctx.userId, display, {
        paymentStatus: r.payment_status ?? null,
        durationMinutes: r.duration_minutes ?? null,
        offeringCategory: r.offering_category ?? null,
        priceInr: r.price_inr ?? null,
        escrowReleaseAt: r.escrow_release_at?.toISOString() ?? null,
        paymentUpdatedAt: r.payment_updated_at?.toISOString() ?? null,
        lifterPayoutStatus: r.lifter_payout_status ?? null,
        amountPaise: r.amount_paise ?? null,
        platformFeePaise: r.platform_fee_paise ?? null,
        lifterPayoutPaise: r.lifter_payout_paise ?? null,
        hasSubmittedFeedback: feedbackGivenSessionIds.has(r.id),
      }),
    ),
    total,
    page: query.page,
    limit: query.limit,
    total_pages: Math.ceil(total / query.limit),
  };
}

export interface LifterSessionRequest {
  session_id: string;
  riser: {
    user_id: string;
    name: string;
    avatar_url: string | null;
    title: string;
  };
  topic: string;
  topic_notes: string | null;
  requested_time: string | null;
  response_deadline: string | null;
  match: { score: number; explanation: string } | null;
  /** null only for a legacy request with no payment row at all. 'created' means
   * the Riser hasn't completed checkout yet — accept() will 402 until this
   * becomes 'paid'. A 'failed' payment never reaches this list: the
   * payment.failed webhook cancels the session immediately (see DRIFT-074's
   * follow-up), so the Lifter never sees a request that can no longer be
   * accepted. */
  payment_status: (typeof sessionPayments.$inferSelect)['status'] | null;
  // Needed by the reschedule slot picker to compute duration-sized bookable
  // start times off the Lifter's own availability. Null for a legacy session
  // whose offering has since been deleted (see the sessions.duration_minutes
  // column comment) — the UI falls back to a sane default in that case.
  duration_minutes: number | null;
}

/**
 * A Lifter's own PENDING session requests, each with a Riser profile snapshot
 * and a live AI match score/reasoning — lets the Lifter decide without opening
 * every request individually. Ordered by response_deadline ascending (most
 * urgent first); an empty array (not a 404) when there are none. The match
 * score is computed live via the existing Expert Matching signals rather than a
 * stored historical snapshot from booking time (no such snapshot is captured
 * anywhere today) — a live "how well does this Riser fit you" score serves the
 * same "decide with full information" intent.
 */
export async function getLifterSessionRequests(lifterId: string): Promise<LifterSessionRequest[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: sessions.id,
      riser_id: sessions.riser_id,
      topic: sessions.topic,
      topic_notes: sessions.topic_notes,
      scheduled_at: sessions.scheduled_at,
      response_deadline: sessions.response_deadline,
      duration_minutes: sessions.duration_minutes,
      riser_name: users.name,
      riser_avatar_url: users.avatar_url,
      riser_role: profiles.current_role,
      riser_company: profiles.current_company,
      payment_status: sessionPayments.status,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.riser_id))
    .leftJoin(profiles, eq(profiles.user_id, sessions.riser_id))
    .leftJoin(sessionPayments, eq(sessionPayments.session_id, sessions.id))
    .where(and(eq(sessions.lifter_id, lifterId), eq(sessions.status, 'PENDING')))
    .orderBy(asc(sessions.response_deadline));

  return Promise.all(
    rows.map(async (row) => {
      // Riser has no stated skills / no profile yet → no meaningful score to
      // show rather than a fabricated one; the UI treats `match: null` as
      // "not enough data" instead of hiding the request.
      const match = await scoredMatchForLifter(row.riser_id, lifterId, []);
      return {
        session_id: row.id,
        riser: {
          user_id: row.riser_id,
          name: row.riser_name,
          avatar_url: row.riser_avatar_url,
          title: buildLifterTitle(row.riser_role, row.riser_company),
        },
        topic: row.topic,
        topic_notes: row.topic_notes,
        requested_time: row.scheduled_at ? row.scheduled_at.toISOString() : null,
        response_deadline: row.response_deadline ? row.response_deadline.toISOString() : null,
        match,
        payment_status: row.payment_status ?? null,
        duration_minutes: row.duration_minutes ?? null,
      };
    }),
  );
}

const UPCOMING_SESSION_STATUSES = ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RESCHEDULE_CONFIRMATION'] as const;

export interface LifterDashboardSessionSummary {
  session_id: string;
  riser_name: string;
  topic: string;
  scheduled_at: string | null;
}

export interface LifterDashboardSummary {
  impact: {
    /** Distinct Risers with at least one COMPLETED session with this Lifter. */
    lives_impacted: number;
    /** Gross session value (what Risers paid) across every COMPLETED session — not
     * the Lifter's net payout (that's `/api/lifter/earnings`'s job). */
    value_created_paise: number;
    /** % of Risers (among those with >=1 completed session) who rebooked (>=2). 0 if lives_impacted is 0. */
    return_rate_pct: number;
    /** Riser-authored feedback average (1-5), null if no feedback yet. */
    avg_rating: number | null;
  };
  pending_request_count: number;
  /** Non-cancelled sessions (any status) scheduled within the current calendar month. */
  sessions_this_month: number;
  /** Distinct Risers with a non-cancelled session scheduled within the current calendar month. */
  active_risers_this_month: number;
  upcoming_sessions: LifterDashboardSessionSummary[];
  recent_completed_sessions: LifterDashboardSessionSummary[];
}

async function loadSessionSummaries(
  lifterId: string,
  statuses: readonly SessionStatus[],
  order: 'asc' | 'desc',
  limit: number,
): Promise<LifterDashboardSessionSummary[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: sessions.id,
      topic: sessions.topic,
      scheduled_at: sessions.scheduled_at,
      riser_name: users.name,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.riser_id))
    .where(and(eq(sessions.lifter_id, lifterId), inArray(sessions.status, statuses)))
    .orderBy(order === 'asc' ? asc(sessions.scheduled_at) : desc(sessions.scheduled_at))
    .limit(limit);

  return rows.map((r) => ({
    session_id: r.id,
    riser_name: r.riser_name,
    topic: r.topic,
    scheduled_at: r.scheduled_at ? r.scheduled_at.toISOString() : null,
  }));
}

/**
 * Single-call summary for the Lifter Dashboard: impact metrics, pending request
 * count, next 3 upcoming sessions, 5 most recent completed sessions.
 */
export async function getLifterDashboardSummary(lifterId: string): Promise<LifterDashboardSummary> {
  const db = getDb();

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const [
    riserCompletionCounts,
    valueCreatedRow,
    avgRating,
    pendingCount,
    monthlyActivity,
    upcoming,
    recentCompleted,
  ] = await Promise.all([
    db
      .select({ riserId: sessions.riser_id, completedCount: count() })
      .from(sessions)
      .where(and(eq(sessions.lifter_id, lifterId), eq(sessions.status, 'COMPLETED')))
      .groupBy(sessions.riser_id),
    db
      .select({ total: sum(sessionPayments.amount_paise) })
      .from(sessionPayments)
      .innerJoin(sessions, eq(sessions.id, sessionPayments.session_id))
      .where(and(eq(sessions.lifter_id, lifterId), eq(sessions.status, 'COMPLETED'))),
    loadAverageRating(lifterId, 'lifter'),
    db
      .select({ n: count() })
      .from(sessions)
      .where(and(eq(sessions.lifter_id, lifterId), eq(sessions.status, 'PENDING'))),
    db
      .select({ n: count(), riserId: sessions.riser_id })
      .from(sessions)
      .where(
        and(
          eq(sessions.lifter_id, lifterId),
          ne(sessions.status, 'CANCELLED'),
          gte(sessions.scheduled_at, startOfMonth),
          lt(sessions.scheduled_at, startOfNextMonth),
        ),
      )
      .groupBy(sessions.riser_id),
    loadSessionSummaries(lifterId, UPCOMING_SESSION_STATUSES, 'asc', 4),
    loadSessionSummaries(lifterId, ['COMPLETED'], 'desc', 5),
  ]);

  const livesImpacted = riserCompletionCounts.length;
  const returningRisers = riserCompletionCounts.filter((r) => r.completedCount >= 2).length;
  const returnRatePct = livesImpacted > 0 ? Math.round((returningRisers / livesImpacted) * 100) : 0;
  const sessionsThisMonth = monthlyActivity.reduce((sum2, r) => sum2 + r.n, 0);

  return {
    impact: {
      lives_impacted: livesImpacted,
      value_created_paise: Number(valueCreatedRow[0]?.total ?? 0),
      return_rate_pct: returnRatePct,
      avg_rating: avgRating,
    },
    pending_request_count: pendingCount[0]?.n ?? 0,
    sessions_this_month: sessionsThisMonth,
    active_risers_this_month: monthlyActivity.length,
    upcoming_sessions: upcoming,
    recent_completed_sessions: recentCompleted,
  };
}

export interface LifterRiserSummary {
  riser_id:         string;
  name:             string;
  avatar_url:       string | null;
  current_role:     string | null;
  current_company:  string | null;
  session_count:    number;
  first_session_at: string;
  last_session_at:  string;
  /** Current trajectory-milestone completion — the Riser's live progress, not a
   * delta captured at the moment of the first session (no such snapshot exists
   * anywhere in the schema; see P4-BE-04.1's report comments). Null if the Riser
   * has no generated trajectory yet. */
  milestones_done:  number | null;
  milestones_total: number | null;
}

export interface ListLifterRisersResult {
  risers:     LifterRiserSummary[];
  total:      number;
  page:       number;
  limit:      number;
  totalPages: number;
}

/**
 * Every Riser this Lifter has completed at least one session with, ordered by
 * most recent session first, paginated. Each Riser's trajectory-milestone
 * completion is read live (current state), not tracked as a delta since their
 * first session — no baseline snapshot is captured anywhere in this schema,
 * and adding one is a bigger change than this story's own scope.
 */
export async function getLifterRisers(
  lifterId: string,
  params: { page: number; limit: number },
): Promise<ListLifterRisersResult> {
  const db = getDb();
  const { page, limit } = params;
  const offset = (page - 1) * limit;

  const grouped = db
    .select({
      riserId:        sessions.riser_id,
      sessionCount:   count().as('session_count'),
      firstSessionAt: sql<string>`min(${sessions.scheduled_at})`.as('first_session_at'),
      lastSessionAt:  sql<string>`max(${sessions.scheduled_at})`.as('last_session_at'),
    })
    .from(sessions)
    .where(and(eq(sessions.lifter_id, lifterId), eq(sessions.status, 'COMPLETED')))
    .groupBy(sessions.riser_id)
    .as('grouped');

  const [{ total }] = await db.select({ total: count() }).from(grouped);

  const rows = await db
    .select({
      riserId:         grouped.riserId,
      sessionCount:    grouped.sessionCount,
      firstSessionAt:  grouped.firstSessionAt,
      lastSessionAt:   grouped.lastSessionAt,
      name:            users.name,
      avatarUrl:       users.avatar_url,
      currentRole:     profiles.current_role,
      currentCompany:  profiles.current_company,
    })
    .from(grouped)
    .innerJoin(users, eq(users.id, grouped.riserId))
    .leftJoin(profiles, eq(profiles.user_id, grouped.riserId))
    .orderBy(desc(grouped.lastSessionAt))
    .limit(limit)
    .offset(offset);

  const riserIds = rows.map((r) => r.riserId);
  const milestoneRows = riserIds.length
    ? await db
        .select({
          userId: careerTrajectories.user_id,
          status: trajectoryMilestones.status,
        })
        .from(careerTrajectories)
        .innerJoin(trajectoryMilestones, eq(trajectoryMilestones.trajectory_id, careerTrajectories.id))
        .where(inArray(careerTrajectories.user_id, riserIds))
    : [];

  const milestonesByRiser = new Map<string, { status: string }[]>();
  for (const row of milestoneRows) {
    const list = milestonesByRiser.get(row.userId) ?? [];
    list.push({ status: row.status });
    milestonesByRiser.set(row.userId, list);
  }

  const risers: LifterRiserSummary[] = rows.map((r) => {
    const milestones = milestonesByRiser.get(r.riserId);
    const stats = milestones ? aggregateTrajectoryStats({ milestones, skills: [] }) : null;
    return {
      riser_id:         r.riserId,
      name:             r.name,
      avatar_url:       r.avatarUrl,
      current_role:     r.currentRole,
      current_company:  r.currentCompany,
      session_count:    r.sessionCount,
      // min()/max() over a subquery come back from the driver as plain strings,
      // not Date instances (unlike a direct column select) — normalize explicitly.
      first_session_at: new Date(r.firstSessionAt).toISOString(),
      last_session_at:  new Date(r.lastSessionAt).toISOString(),
      milestones_done:  stats?.milestonesDone ?? null,
      milestones_total: stats?.totalMilestones ?? null,
    };
  });

  return { risers, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export type LifterEarningsDisplayStatus = 'in_escrow' | 'pending' | 'completed' | 'failed';

export interface LifterEarningsSessionRow {
  id:                  string;
  session_id:          string;
  status:              string;
  /** Consolidated status for the Earnings table/filter tabs — folds in the
   * joined lifter_payouts row's own status (RazorPayX payout lifecycle),
   * not just session_payments' coarser escrow-level status. */
  display_status:      LifterEarningsDisplayStatus;
  amount_paise:        number;
  platform_fee_paise:  number;
  lifter_payout_paise: number;
  escrow_release_at:   string | null;
  created_at:          string;
  session_topic:       string;
  riser_id:            string;
  riser_name:          string;
  riser_avatar_url:    string | null;
}

/** payoutStatus wins when present (it's the more granular, ground-truth RazorPayX
 * lifecycle); session_payments' own status is the fallback before a payout row
 * exists at all yet. */
function computeDisplayStatus(
  sessionPaymentStatus: string,
  payoutStatus: string | null,
): LifterEarningsDisplayStatus {
  if (payoutStatus === 'processed' || payoutStatus === 'manual') return 'completed';
  if (payoutStatus === 'queued' || payoutStatus === 'processing') return 'pending';
  if (payoutStatus === 'failed' || payoutStatus === 'reversed') return 'failed';

  if (sessionPaymentStatus === 'in_escrow') return 'in_escrow';
  if (sessionPaymentStatus === 'released' || sessionPaymentStatus === 'payout_reversed') return 'pending';
  return 'failed';
}

export interface LifterEarningsMonthlySnapshot {
  month: string;
  total_earned_paise: number;
}

export interface LifterEarningsResult {
  summary: {
    total_earned_paise:         number;
    in_escrow_paise:            number;
    released_paise:             number;
    current_month_earned_paise: number;
  };
  monthly_snapshot: LifterEarningsMonthlySnapshot[];
  sessions: LifterEarningsSessionRow[];
}

const SNAPSHOT_MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** Last `months` calendar months (oldest first, ending with the current month),
 * zero-filled — built from rows already fetched by the caller rather than a
 * second query. */
function buildMonthlySnapshot(
  rows: { status: string; created_at: Date; lifter_payout_paise: number }[],
  now: Date,
  months = 6,
): LifterEarningsMonthlySnapshot[] {
  const buckets: LifterEarningsMonthlySnapshot[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const bucketStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const bucketEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const total = rows
      .filter(
        (p) =>
          EARNED_PAYMENT_STATUSES.includes(p.status) &&
          p.created_at >= bucketStart &&
          p.created_at < bucketEnd,
      )
      .reduce((acc, p) => acc + p.lifter_payout_paise, 0);
    buckets.push({
      month: SNAPSHOT_MONTH_LABELS[bucketStart.getMonth()]!,
      total_earned_paise: total,
    });
  }
  return buckets;
}

// A payment counts toward earnings once escrow is funded — 'payout_reversed' is
// money still owed (a payout bounced and will be retried), so it stays in the
// earned/held buckets rather than dropping out.
const EARNED_PAYMENT_STATUSES = ['in_escrow', 'released', 'payout_reversed'];

/**
 * Earnings overview for a Lifter: cumulative + current-month totals (gross,
 * platform commission, net payout), plus a per-session breakdown with the
 * paying Riser's identity attached.
 */
export async function getLifterEarnings(lifterId: string, months = 6): Promise<LifterEarningsResult> {
  const db = getDb();

  const rows = await db
    .select({
      id:                 sessionPayments.id,
      session_id:         sessionPayments.session_id,
      status:             sessionPayments.status,
      payout_status:      lifterPayouts.status,
      amount_paise:       sessionPayments.amount_paise,
      platform_fee_paise: sessionPayments.platform_fee_paise,
      lifter_payout_paise: sessionPayments.lifter_payout_paise,
      escrow_release_at:  sessionPayments.escrow_release_at,
      created_at:         sessionPayments.created_at,
      session_topic:      sessions.topic,
      riser_id:           users.id,
      riser_name:         users.name,
      riser_avatar_url:   users.avatar_url,
    })
    .from(sessionPayments)
    .innerJoin(sessions, eq(sessions.id, sessionPayments.session_id))
    .innerJoin(users, eq(users.id, sessionPayments.riser_id))
    .leftJoin(lifterPayouts, eq(lifterPayouts.session_payment_id, sessionPayments.id))
    .where(eq(sessionPayments.lifter_id, lifterId))
    .orderBy(desc(sessionPayments.created_at));

  const totalEarned = rows
    .filter((p) => EARNED_PAYMENT_STATUSES.includes(p.status))
    .reduce((acc, p) => acc + p.lifter_payout_paise, 0);

  const inEscrow = rows
    .filter((p) => p.status === 'in_escrow' || p.status === 'payout_reversed')
    .reduce((acc, p) => acc + p.lifter_payout_paise, 0);

  const released = rows
    .filter((p) => p.status === 'released')
    .reduce((acc, p) => acc + p.lifter_payout_paise, 0);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const currentMonthEarned = rows
    .filter((p) => EARNED_PAYMENT_STATUSES.includes(p.status) && p.created_at >= monthStart)
    .reduce((acc, p) => acc + p.lifter_payout_paise, 0);

  return {
    summary: {
      total_earned_paise:         totalEarned,
      in_escrow_paise:            inEscrow,
      released_paise:             released,
      current_month_earned_paise: currentMonthEarned,
    },
    monthly_snapshot: buildMonthlySnapshot(rows, now, months),
    sessions: rows.map((r) => ({
      id:                  r.id,
      session_id:          r.session_id,
      status:              r.status,
      display_status:      computeDisplayStatus(r.status, r.payout_status),
      amount_paise:        r.amount_paise,
      platform_fee_paise:  r.platform_fee_paise,
      lifter_payout_paise: r.lifter_payout_paise,
      escrow_release_at:   r.escrow_release_at?.toISOString() ?? null,
      created_at:          r.created_at.toISOString(),
      session_topic:       r.session_topic,
      riser_id:            r.riser_id,
      riser_name:          r.riser_name,
      riser_avatar_url:    r.riser_avatar_url,
    })),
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
    .select({
      status: sessionPayments.status,
      escrow_release_at: sessionPayments.escrow_release_at,
      updated_at: sessionPayments.updated_at,
      lifter_payout_status: lifterPayouts.status,
      amount_paise: sessionPayments.amount_paise,
      platform_fee_paise: sessionPayments.platform_fee_paise,
      lifter_payout_paise: sessionPayments.lifter_payout_paise,
    })
    .from(sessionPayments)
    .leftJoin(lifterPayouts, eq(lifterPayouts.session_payment_id, sessionPayments.id))
    .where(eq(sessionPayments.session_id, sessionId))
    .limit(1);
  const offering = row.offering_id
    ? (
        await db
          .select({
            category: serviceOfferings.category,
            price: serviceOfferings.price_inr,
          })
          .from(serviceOfferings)
          .where(eq(serviceOfferings.id, row.offering_id))
          .limit(1)
      )[0]
    : undefined;
  const [ownFeedback] = await db
    .select({ id: sessionFeedback.id })
    .from(sessionFeedback)
    .where(and(eq(sessionFeedback.session_id, sessionId), eq(sessionFeedback.author_id, ctx.userId)))
    .limit(1);
  return toDetailView(row, ctx.userId, display, {
    paymentStatus: payment?.status ?? null,
    // The session's own real column (set at booking time) — not the
    // offering's current duration, which can drift or vanish (offering
    // edited or deleted) after the session already happened.
    durationMinutes: row.duration_minutes ?? null,
    offeringCategory: offering?.category ?? null,
    priceInr: offering?.price ?? null,
    escrowReleaseAt: payment?.escrow_release_at?.toISOString() ?? null,
    paymentUpdatedAt: payment?.updated_at?.toISOString() ?? null,
    lifterPayoutStatus: payment?.lifter_payout_status ?? null,
    amountPaise: payment?.amount_paise ?? null,
    platformFeePaise: payment?.platform_fee_paise ?? null,
    lifterPayoutPaise: payment?.lifter_payout_paise ?? null,
    hasSubmittedFeedback: Boolean(ownFeedback),
  });
}

// ─── Booking ──────────────────────────────────────────────────────────────────

/** Sessions booked by this Riser in the current UTC calendar month that
 * actually consumed a booking slot — excludes CANCELLED/EXPIRED/NO_SHOW,
 * which never happened and shouldn't count against the monthly allowance. */
export async function sessionsBookedThisMonthByRiser(riserId: string): Promise<number> {
  const db = getDb();
  const now = new Date();
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const startOfNextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const [row] = await db
    .select({ n: count() })
    .from(sessions)
    .where(
      and(
        eq(sessions.riser_id, riserId),
        gte(sessions.created_at, startOfMonth),
        lt(sessions.created_at, startOfNextMonth),
        inArray(sessions.status, NON_TERMINAL_SESSION_STATUSES),
      ),
    );
  return row?.n ?? 0;
}

export async function bookSession(
  ctx: TrajectoryAuthContext,
  input: BookSessionRequest,
): Promise<BookSessionResponse> {
  const plan = resolvePlan(ctx);
  if (!(await hasFeature(plan, 'lifterBooking'))) throw new TierForbiddenError();
  const bookedThisMonth = await sessionsBookedThisMonthByRiser(ctx.userId);
  if (!(await canBookAnotherSession(plan, bookedThisMonth))) throw new SessionQuotaReachedError();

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
        // Captured here, at the moment of booking — same treatment as
        // topic (also copied from the offering) and session_payments'
        // amount_paise, so this session keeps its own real duration even if
        // the offering is later edited or deleted (see the sessions.schema.ts
        // column comment).
        duration_minutes: offering.duration,
        status:       'PENDING',
        topic:        offering.title,
        topic_notes:  input.topic_notes ?? null,
        scheduled_at: proposedTime,
        // D185: the flat 24h response window must never extend past the session's
        // own start time — a same-day booking would otherwise show a deadline
        // later than the session itself.
        response_deadline: new Date(
          Math.min(
            Date.now() + config.SESSION_RESPONSE_WINDOW_HOURS * 60 * 60 * 1000,
            proposedTime.getTime(),
          ),
        ),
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

  // Fire-and-forget, same convention as notifyBookingConfirmed in
  // video.service.ts — a notification hiccup must never block booking itself.
  // D181/D186: the Lifter otherwise had no signal at all that a request came
  // in until they happened to check Session Requests.
  notifyBookingRequested(row.id).catch((err) => {
    console.error('[sessions.service] failed to notify booking requested', err);
  });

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
      .set({
        status: rule.to,
        // Leaving PENDING by any path means the Lifter has effectively responded
        // (or the Riser withdrew) — the response-window deadline no longer applies.
        ...(row.status === 'PENDING' ? { response_deadline: null } : {}),
        // This is a genuine, deliberate end (the Lifter's own "End Session"
        // action) — it deserves the same ended_at the reactive webhook path
        // sets, not a null one just because a human triggered it instead.
        ...(action === 'complete' ? { ended_at: new Date() } : {}),
      })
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

    // This manual path used to stop here — no escrow start, no feedback
    // notification — even though it's just as real a completion as the
    // webhook path. Now it does the same two things that path does, so
    // "End Session" (Zoom's "End for All") behaves like a genuine finish for
    // both parties, not a half-completed one that only flips the status.
    handleSessionCompleted(sessionId).catch((err) => {
      console.error('[sessions.service] failed to start escrow after manual completion', err);
    });
    notifyFeedbackRequested(sessionId).catch((err) => {
      console.error('[sessions.service] failed to notify feedback requested after manual completion', err);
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
  if (!['PENDING', 'ACCEPTED', 'SCHEDULED', 'PENDING_RESCHEDULE_CONFIRMATION'].includes(row.status)) {
    throw new InvalidTransitionError(`cannot decline from ${row.status}`);
  }

  // Move the money FIRST, same principle as resolveDispute: if the refund fails,
  // the session must NOT already be marked CANCELLED — otherwise the error
  // bubbles up as a 500 while the Riser's payment is stranded 'paid' with no
  // refund and no way to retry through this same path (decline already "happened").
  // Declining happens before the session ever runs, so any captured payment is
  // still pre-escrow ('paid', not yet 'in_escrow') — refund it directly rather
  // than through the dispute-resolution refund path (that one requires 'in_escrow').
  await refundSessionPayment(sessionId, ctx.userId, 'session_declined');

  const db = getDb();
  const [updated] = await db
    .update(sessions)
    .set({ status: 'CANCELLED', cancelled_by: ctx.userId, response_deadline: null, proposed_alternative_at: null })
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

// ─── Reschedule (either party proposes) → the other party confirms/rejects ────

/**
 * Either party proposes an alternative time for a pending/accepted request.
 * Unlike a direct accept, this does NOT confirm the session — it moves to
 * PENDING_RESCHEDULE_CONFIRMATION and waits for the *other* party's explicit
 * accept/reject (respondToReschedule) before the new time is actually
 * committed. Records who proposed it (reschedule_proposed_by) so
 * respondToReschedule can block the proposer from responding to themselves.
 */
export async function rescheduleSession(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  input: RescheduleRequest,
): Promise<SessionView> {
  const row = await loadSessionForActor(sessionId, ctx, 'participant');
  if (!['PENDING', 'ACCEPTED', 'SCHEDULED'].includes(row.status)) {
    throw new InvalidTransitionError(`cannot reschedule from ${row.status}`);
  }

  const db = getDb();
  // The session's own real column (set at booking time) — not the offering's
  // current duration, which can drift or vanish (offering edited or deleted)
  // after the session was booked.
  if (row.duration_minutes === null) {
    console.warn('[sessions.service] session has no recorded duration — guessing default for reschedule slot check', {
      sessionId: row.id,
    });
  }
  const durationMinutes = row.duration_minutes ?? 60;

  const proposedTime = new Date(input.proposed_time);
  // Exclude this session from the open-slot check so it can move (incl. overlap of its own old slot).
  // Always checked against the Lifter's calendar — the Lifter is the one with
  // an availability schedule, regardless of which party is proposing.
  await assertSlotBookable(row.lifter_id, proposedTime, durationMinutes, sessionId);

  const [updated] = await db
    .update(sessions)
    .set({
      status: 'PENDING_RESCHEDULE_CONFIRMATION',
      proposed_alternative_at: proposedTime,
      response_deadline: null,
      reschedule_proposed_by: ctx.userId,
    })
    .where(eq(sessions.id, sessionId))
    .returning();

  await writeAudit(ctx.userId, 'SESSION_RESCHEDULE_PROPOSED', sessionId, {
    action: 'reschedule',
    original_scheduled_at: row.scheduled_at?.toISOString() ?? null,
    proposed_alternative_at: proposedTime.toISOString(),
  });
  return toSessionView(updated!);
}

/**
 * The party who did NOT propose the pending reschedule accepts or rejects it.
 * - accept: re-validates the slot is still open (time may have passed since it
 *   was proposed), commits proposed_alternative_at into scheduled_at, and
 *   confirms the session (ACCEPTED).
 * - reject: cancels the session, refunds the pre-escrow payment, and returns
 *   alternative Lifters — same recovery path as a direct decline.
 */
export async function respondToReschedule(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  action: 'accept' | 'reject',
): Promise<{ session: SessionView; alternatives: AlternativeLifter[] }> {
  const db = getDb();
  const [row] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!row) throw new SessionNotFoundError();
  if (row.riser_id !== ctx.userId && row.lifter_id !== ctx.userId) throw new SessionForbiddenError();
  if (row.status !== 'PENDING_RESCHEDULE_CONFIRMATION') {
    throw new InvalidTransitionError(`cannot respond to reschedule from ${row.status}`);
  }
  // The proposer can't accept/reject their own proposal — only the other party can.
  if (row.reschedule_proposed_by === ctx.userId) throw new SessionForbiddenError();

  if (action === 'reject') {
    await refundSessionPayment(sessionId, ctx.userId, 'reschedule_rejected');
    const [updated] = await db
      .update(sessions)
      .set({ status: 'CANCELLED', cancelled_by: ctx.userId, proposed_alternative_at: null, reschedule_proposed_by: null })
      .where(eq(sessions.id, sessionId))
      .returning();
    await writeAudit(ctx.userId, 'SESSION_RESCHEDULE_REJECTED', sessionId, {
      rejected_alternative_at: row.proposed_alternative_at?.toISOString() ?? null,
    });
    const alternatives = await findAlternativeLifters(row.lifter_id, row.offering_id);
    return { session: toSessionView(updated!), alternatives };
  }

  const proposedTime = row.proposed_alternative_at;
  if (!proposedTime) throw new InvalidTransitionError('no proposed alternative time to accept');

  // The session's own real column (set at booking time) — not the offering's
  // current duration, which can drift or vanish (offering edited or deleted)
  // after the session was booked.
  if (row.duration_minutes === null) {
    console.warn('[sessions.service] session has no recorded duration — guessing default for reschedule-accept slot check', {
      sessionId: row.id,
    });
  }
  const durationMinutes = row.duration_minutes ?? 60;

  // Re-validate: time may have passed since it was proposed, so re-check the
  // slot is still open rather than trusting the state from propose-time.
  await assertSlotBookable(row.lifter_id, proposedTime, durationMinutes, sessionId);

  let updated: typeof sessions.$inferSelect;
  try {
    [updated] = await db
      .update(sessions)
      .set({ status: 'ACCEPTED', scheduled_at: proposedTime, proposed_alternative_at: null, reschedule_proposed_by: null })
      .where(eq(sessions.id, sessionId))
      .returning();
  } catch (err) {
    if (mapsUniqueViolation(err)) throw new SlotUnavailableError();
    throw err;
  }

  // D-followup: this used to stop at ACCEPTED with no video room, leaving the
  // session permanently un-joinable (Join Session only ever enables for
  // SCHEDULED/IN_PROGRESS) — accepting a rescheduled time is just as real a
  // confirmation as accepting the original request, so mirror
  // acceptSessionAndCreateRoom's room-creation + SCHEDULED transition here.
  const roomId = await ensureVideoRoom(updated!, new Date());
  const [scheduled] = await db
    .update(sessions)
    .set({ status: 'SCHEDULED', video_room_id: roomId })
    .where(eq(sessions.id, sessionId))
    .returning();

  await writeAudit(ctx.userId, 'SESSION_RESCHEDULE_CONFIRMED', sessionId, {
    scheduled_at: proposedTime.toISOString(),
  });

  // Fire-and-forget, same convention as elsewhere — must not block the
  // reschedule-accept flow itself. Cancel the reminders scheduled off the old
  // time before scheduling fresh ones off the new proposedTime.
  notifyRescheduleConfirmed(sessionId, ctx.userId).catch((err) => {
    console.error('[sessions.service] failed to notify reschedule confirmed', err);
  });
  cancelSessionReminders(sessionId)
    .then(() => scheduleSessionReminders(sessionId, proposedTime))
    .catch((err) => {
      console.error('[sessions.service] failed to reschedule session reminders', err);
    });

  return { session: toSessionView(scheduled!), alternatives: [] };
}

// ─── Response-window expiry (auto-decline unanswered requests) ────────────────

export interface ResponseExpirySweepResult {
  scanned: number;
  expired: number;
}

/**
 * Finds PENDING sessions whose response_deadline has passed — the Lifter never
 * accepted/declined/proposed an alternative — and auto-expires them: refunds
 * the pre-escrow payment, notifies the Riser with alternative Lifters, and
 * marks the session EXPIRED (system-driven, not a Lifter/Riser decision, so no
 * cancelled_by actor). Idempotent — only ever matches sessions still PENDING
 * with a still-past deadline, so a session this sweep already settled can't be
 * processed twice.
 */
export async function runSessionResponseExpirySweep(now = new Date()): Promise<ResponseExpirySweepResult> {
  const db = getDb();
  const rows = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.status, 'PENDING'), lt(sessions.response_deadline, now)));

  let expired = 0;
  for (const row of rows) {
    try {
      // Money first, same principle as declineSession/resolveDispute: if the
      // refund fails, leave the session PENDING (still past-deadline, so the
      // next sweep tick retries it) rather than marking it EXPIRED with the
      // Riser's payment stranded and no path back to this handler.
      await refundSessionPayment(row.id, null, 'session_expired');

      const [updated] = await db
        .update(sessions)
        .set({ status: 'EXPIRED', response_deadline: null })
        .where(and(eq(sessions.id, row.id), eq(sessions.status, 'PENDING')))
        .returning({ id: sessions.id });
      if (!updated) continue; // lost a race with a concurrent Lifter response

      await writeAudit(row.riser_id, 'SESSION_EXPIRED', row.id, {
        reason: 'no_lifter_response_within_window',
        response_deadline: row.response_deadline?.toISOString() ?? null,
      });

      const alternatives = await findAlternativeLifters(row.lifter_id, row.offering_id);
      await dispatchNotification({
        userId: row.riser_id,
        type: 'session_request_expired',
        payload: {
          session_id: row.id,
          message: "Your session request expired because the Lifter didn't respond in time. Here are some alternatives.",
          alternatives,
        },
      });

      expired++;
    } catch (err) {
      // One session's refund/notify failure must not block the rest of the sweep.
      console.error('[sessions.service] response-expiry sweep failed for session', {
        sessionId: row.id,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { scanned: rows.length, expired };
}
