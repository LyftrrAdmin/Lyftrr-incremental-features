import { and, avg, count, desc, eq, inArray } from 'drizzle-orm';
import { getDb } from '../db';
import { sessions, sessionFeedback, users, profiles, auditLogs } from '../db/schema';
import { buildLifterTitle } from './connect-lifters.service';
import {
  SessionNotFoundError,
  SessionForbiddenError,
  InvalidTransitionError,
} from './sessions.service';
import { DEFAULT_DURATION_MINUTES } from './video.service';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { feedbackViewSchema } from '../contracts/feedback';
import { refreshReputationScore } from './reputation.service';
import { triggerScopedRecalcForSessionFeedback } from './trajectory-job-processor';
import type {
  SubmitRiserFeedbackRequest,
  SubmitLifterFeedbackRequest,
  FeedbackView,
  SessionFeedbackPair,
  LifterReviewsQuery,
  LifterReviewsResponse,
} from '../contracts/feedback';

// Feedback may only be left within this window after the session ends.
export const FEEDBACK_WINDOW_MS = 72 * 60 * 60 * 1000; // 72 hours

// result_tags values that plausibly mean the session moved the Riser's roadmap
// forward — gates the P3-SYS-01.1 scoped-recalc trigger below so it doesn't fire
// on every feedback submission regardless of relevance.
const SCOPED_RECALC_RESULT_TAGS: ReadonlySet<string> = new Set([
  'improved_skills',
  'got_unstuck',
  'gained_clarity',
]);

const UNIQUE_VIOLATION = '23505'; // Postgres: one-feedback-per-side guard tripped.

type AuthorRole = 'riser' | 'lifter';

// ─── Typed errors (mapped to HTTP status in the route) ────────────────────────

export class SubmissionWindowClosedError extends Error { constructor() { super('submission_window_closed'); } }
export class AlreadyGaveFeedbackError extends Error { constructor() { super('already_gave_feedback'); } }

const EMPTY_DISPLAY = { name: '', title: '' };

// ─── Helpers ──────────────────────────────────────────────────────────────────

function mapsUniqueViolation(err: unknown): boolean {
  const hasCode = (e: unknown): boolean =>
    typeof e === 'object' && e !== null && (e as { code?: string }).code === UNIQUE_VIOLATION;
  // Drizzle wraps the pg error in DrizzleQueryError; the real code is on `.cause`.
  return hasCode(err) || hasCode((err as { cause?: unknown })?.cause);
}

/** Display data (name + title) for a set of users; missing/sparse profiles degrade to empty strings. */
async function loadAuthorDisplay(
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
    .leftJoin(profiles, eq(profiles.user_id, users.id))
    .where(inArray(users.id, userIds));

  for (const r of rows) {
    map.set(r.id, { name: r.name, title: buildLifterTitle(r.role, r.company) });
  }
  return map;
}

// First name only — used on the PUBLIC lifter-reviews list. The private
// participant view (GET /sessions/:id/feedback) keeps the full name; the two
// participants already know each other from the session, so there's nothing to
// anonymize there.
function firstNameOnly(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

// ─── Submit feedback (riser→lifter or lifter→riser) ───────────────────────────

function sessionDate(session: typeof sessions.$inferSelect): string {
  return (session.ended_at ?? session.scheduled_at ?? session.created_at).toISOString();
}

// A session that never actually ran has nothing to review, regardless of who
// asks — distinct from IN_PROGRESS/COMPLETED, where a real call happened.
const FEEDBACK_INELIGIBLE_STATUSES: ReadonlySet<string> = new Set([
  'PENDING', 'ACCEPTED', 'SCHEDULED', 'PENDING_RESCHEDULE_CONFIRMATION',
  'CANCELLED', 'EXPIRED', 'NO_SHOW',
]);

/** Whether the session's own fixed scheduled end (scheduled_at + its own
 * recorded duration) has passed — the same anchor Uber/Airbnb-style
 * platforms use instead of waiting on a live, third-party signal that the
 * call is "really" over. */
function hasScheduledEndPassed(session: typeof sessions.$inferSelect, now = new Date()): boolean {
  if (!session.scheduled_at) return true; // no schedule to wait on — don't block
  // duration_minutes is captured on the row at booking time — only missing
  // for a session booked before that column existed whose offering has
  // since been deleted too (genuinely unrecoverable, hence the loud log).
  if (session.duration_minutes === null) {
    console.warn('[feedback.service] session has no recorded duration — guessing default for scheduled-end check', {
      sessionId: session.id,
    });
  }
  const durationMinutes = session.duration_minutes ?? DEFAULT_DURATION_MINUTES;
  return now.getTime() >= session.scheduled_at.getTime() + durationMinutes * 60_000;
}

/**
 * Record one participant's feedback about a session. `authorRole` picks the
 * side: 'riser' for POST /feedback, 'lifter' for POST /lifter-feedback. The
 * caller must be that side of the session, and the 72h post-session window
 * must still be open.
 *
 * Eligibility is intentionally independent per side, mirroring how Uber/Lyft
 * (rate the instant your own trip ends) and Airbnb (each side reviews within
 * its own window, never gated on the other) handle this — not gated on the
 * session's shared `status` field reaching COMPLETED, which depends on a
 * passive, sometimes-delayed 100ms webhook (or the Lifter's own separate "End
 * Session" action) and used to make both sides wait on a signal neither of
 * them controls. A caller can submit once the session actually happened
 * (reached IN_PROGRESS or later) and *they personally* attended, once the
 * session's own fixed scheduled end time has passed — they don't need the
 * other party to have left, or the backend to have already finalized things.
 */
export async function submitFeedback(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  authorRole: 'riser',
  input: SubmitRiserFeedbackRequest,
): Promise<FeedbackView>;
export async function submitFeedback(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  authorRole: 'lifter',
  input: SubmitLifterFeedbackRequest,
): Promise<FeedbackView>;
export async function submitFeedback(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  authorRole: AuthorRole,
  input: SubmitRiserFeedbackRequest | SubmitLifterFeedbackRequest,
): Promise<FeedbackView> {
  const db = getDb();
  const [session] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!session) throw new SessionNotFoundError();

  // The caller must be the specific side that `authorRole` names — a riser can
  // only leave riser→lifter feedback, and vice versa. Anyone else is forbidden.
  const expectedAuthorId = authorRole === 'riser' ? session.riser_id : session.lifter_id;
  if (ctx.userId !== expectedAuthorId) throw new SessionForbiddenError();

  if (FEEDBACK_INELIGIBLE_STATUSES.has(session.status)) {
    throw new InvalidTransitionError(`cannot leave feedback while ${session.status}`);
  }
  if (session.status !== 'COMPLETED') {
    // IN_PROGRESS: not yet finalized, but a real call happened — allow this
    // side to submit once they actually attended and the scheduled end has
    // passed, without waiting on the other party or on a webhook.
    const authorJoinedAt = authorRole === 'riser' ? session.riser_joined_at : session.lifter_joined_at;
    if (!authorJoinedAt || !hasScheduledEndPassed(session)) {
      throw new InvalidTransitionError(`cannot leave feedback while ${session.status}`);
    }
  }

  // 72h window is measured from the session end. A COMPLETED session should always
  // have ended_at; treat a missing one as "just ended" so feedback isn't blocked.
  const endedAt = session.ended_at ?? session.scheduled_at ?? session.created_at;
  if (Date.now() - endedAt.getTime() > FEEDBACK_WINDOW_MS) {
    throw new SubmissionWindowClosedError();
  }

  const subjectId = authorRole === 'riser' ? session.lifter_id : session.riser_id;
  const riserInput = authorRole === 'riser' ? (input as SubmitRiserFeedbackRequest) : null;
  const lifterInput = authorRole === 'lifter' ? (input as SubmitLifterFeedbackRequest) : null;

  let row: typeof sessionFeedback.$inferSelect;
  try {
    row = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(sessionFeedback)
        .values({
          session_id:      sessionId,
          author_id:       ctx.userId,
          subject_id:      subjectId,
          author_role:     authorRole,
          rating:          input.rating,
          comment:         input.comment ?? null,
          outcome_tags:    riserInput?.outcome_tags ?? [],
          result_tags:     riserInput?.result_tags ?? [],
          mentee_prepared: lifterInput?.mentee_prepared ?? null,
        })
        .returning();

      // Only a riser→lifter review moves the needle on a Lifter's public rating.
      if (authorRole === 'riser') {
        const [agg] = await tx
          .select({ avgRating: avg(sessionFeedback.rating), ratingCount: count() })
          .from(sessionFeedback)
          .where(and(eq(sessionFeedback.subject_id, subjectId), eq(sessionFeedback.author_role, 'riser')));

        await tx
          .update(profiles)
          .set({ rating_avg: agg?.avgRating ?? null, rating_count: agg?.ratingCount ?? 0 })
          .where(eq(profiles.user_id, subjectId));

        // AI matching-weight refresh: no explicit call needed here — a DB trigger
        // (lifter_match_index_sync_rating_reliability, db/index.ts) fires on this
        // rating_avg write automatically and keeps lifter_match_index current.
      }

      return inserted!;
    });
  } catch (err) {
    if (mapsUniqueViolation(err)) throw new AlreadyGaveFeedbackError();
    throw err;
  }

  await db.insert(auditLogs).values({
    actor_user_id: ctx.userId,
    action:        'FEEDBACK_SUBMITTED',
    entity_type:   'session',
    entity_id:     sessionId,
    metadata:      { author_role: authorRole, rating: input.rating },
  });

  // Feedback is one of the two reputation-score inputs (alongside reliability
  // events) — the *subject's* score in whichever role they were just rated.
  const subjectRole = authorRole === 'riser' ? 'lifter' : 'riser';
  refreshReputationScore(subjectId, subjectRole).catch((err) => {
    console.error('[feedback.service] failed to refresh reputation score after feedback', err);
  });

  // P3-SYS-01.1: recalculate the Riser's current stage when their own result_tags
  // signal something actually moved (not on every submission — a session's
  // outcome tags are the only manual signal we have that the session changed
  // anything the roadmap should reflect; there's no session→milestone link to
  // target a more specific stage). Riser-authored only — a Lifter rating their
  // Riser has no result_tags and isn't the one whose trajectory would update.
  if (authorRole === 'riser' && riserInput?.result_tags?.some((tag) => SCOPED_RECALC_RESULT_TAGS.has(tag))) {
    triggerScopedRecalcForSessionFeedback(ctx.userId).catch((err) => {
      console.error('[feedback.service] failed to trigger scoped recalc after feedback', err);
    });
  }

  const display = await loadAuthorDisplay([ctx.userId]);
  return toFeedbackView(row, display.get(ctx.userId) ?? EMPTY_DISPLAY, sessionDate(session), false);
}

function toFeedbackView(
  row: typeof sessionFeedback.$inferSelect,
  author: { name: string; title: string },
  sessionDateIso: string,
  anonymize: boolean,
): FeedbackView {
  return feedbackViewSchema.parse({
    id:              row.id,
    session_id:      row.session_id,
    rating:          row.rating,
    comment:         row.comment ?? null,
    outcome_tags:    row.outcome_tags ?? [],
    result_tags:     row.result_tags ?? [],
    mentee_prepared: row.mentee_prepared ?? null,
    author_name:     anonymize ? firstNameOnly(author.name) : author.name,
    author_title:    author.title,
    session_date:    sessionDateIso,
    created_at:      row.created_at.toISOString(),
  });
}

// ─── Both sides of a session's feedback (participant view) ────────────────────

/**
 * The feedback on one session, relative to the caller: `given` is what the caller
 * left about the other party; `received` is what the other party left about the
 * caller. Either side may be null if that party hasn't left feedback yet. Only the
 * two participants may read it (404 unknown, 403 non-participant).
 */
export async function getSessionFeedback(
  ctx: TrajectoryAuthContext,
  sessionId: string,
): Promise<SessionFeedbackPair> {
  const db = getDb();
  const [session] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!session) throw new SessionNotFoundError();
  if (ctx.userId !== session.riser_id && ctx.userId !== session.lifter_id) {
    throw new SessionForbiddenError();
  }

  const rows = await db
    .select()
    .from(sessionFeedback)
    .where(eq(sessionFeedback.session_id, sessionId));

  const givenRow = rows.find((r) => r.author_id === ctx.userId) ?? null;
  const receivedRow = rows.find((r) => r.subject_id === ctx.userId) ?? null;

  const display = await loadAuthorDisplay([givenRow, receivedRow]
    .filter((r): r is typeof rows[number] => r !== null)
    .map((r) => r.author_id));
  const sessionDateIso = sessionDate(session);
  const view = (r: typeof rows[number] | null): FeedbackView | null =>
    r ? toFeedbackView(r, display.get(r.author_id) ?? EMPTY_DISPLAY, sessionDateIso, false) : null;

  return {
    session_id: sessionId,
    given:      view(givenRow),
    received:   view(receivedRow),
  };
}

// ─── Public reviews (riser→lifter only) ───────────────────────────────────────

/**
 * A Lifter's public reviews: riser-authored feedback where the Lifter is the
 * subject. Lifter-authored (private) feedback is structurally excluded by the
 * author_role filter. Newest first, paginated.
 */
export async function getLifterPublicFeedback(
  lifterId: string,
  query: LifterReviewsQuery,
): Promise<LifterReviewsResponse> {
  const db = getDb();
  const where = and(
    eq(sessionFeedback.subject_id, lifterId),
    eq(sessionFeedback.author_role, 'riser'),
  );

  const [{ total }] = await db
    .select({ total: count() })
    .from(sessionFeedback)
    .where(where);

  const rows = await db
    .select({ feedback: sessionFeedback, session: sessions })
    .from(sessionFeedback)
    .innerJoin(sessions, eq(sessions.id, sessionFeedback.session_id))
    .where(where)
    .orderBy(desc(sessionFeedback.created_at))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  const display = await loadAuthorDisplay([...new Set(rows.map((r) => r.feedback.author_id))]);
  return {
    reviews: rows.map((r) =>
      toFeedbackView(r.feedback, display.get(r.feedback.author_id) ?? EMPTY_DISPLAY, sessionDate(r.session), true),
    ),
    total,
    page: query.page,
    limit: query.limit,
    total_pages: Math.ceil(total / query.limit),
  };
}
