import { and, avg, count, eq } from 'drizzle-orm';
import { getDb } from '../db';
import { sessions, sessionFeedback, sessionReliabilityEvents, reputationConfig, profiles } from '../db/schema';

export type ReliabilityRole = 'riser' | 'lifter';

export interface ReputationScore {
  score: number | null;
  status: 'insufficient_data' | 'scored';
  sessions_counted: number;
  /** The reliability-only sub-score (before blending in feedback rating) — kept
   * distinct so callers (e.g. lifter-match.utils.ts) can weight reliability
   * independently instead of re-decomposing the blended score above. */
  reliability_score: number | null;
}

const DEFAULT_CONFIG = {
  no_show_penalty: 25,
  late_join_penalty: 10,
  cancellation_penalty: 15,
  reliability_weight_pct: 60,
  min_sessions_for_score: 3,
};

/** The one singleton config row — seeded by migration 0028. Falls back to the
 * same defaults as that migration if it's somehow missing (defensive only). */
async function loadConfig(): Promise<typeof DEFAULT_CONFIG> {
  const db = getDb();
  const [row] = await db.select().from(reputationConfig).limit(1);
  return row ?? DEFAULT_CONFIG;
}

/** Counts of each system-observed reliability event for this user, in this role. */
async function loadReliabilityCounts(
  userId: string,
  role: ReliabilityRole,
): Promise<Record<'no_show' | 'late_join' | 'cancellation', number>> {
  const db = getDb();
  const rows = await db
    .select({ eventType: sessionReliabilityEvents.event_type, n: count() })
    .from(sessionReliabilityEvents)
    .where(and(eq(sessionReliabilityEvents.user_id, userId), eq(sessionReliabilityEvents.role, role)))
    .groupBy(sessionReliabilityEvents.event_type);

  const counts = { no_show: 0, late_join: 0, cancellation: 0 };
  for (const row of rows) counts[row.eventType] = row.n;
  return counts;
}

/** The average rating this user received while acting in `role`. Riser role
 * reads lifter-authored feedback about them (never aggregated before this
 * story); lifter role mirrors what profiles.rating_avg already tracks. */
export async function loadAverageRating(userId: string, role: ReliabilityRole): Promise<number | null> {
  const db = getDb();
  // The feedback *about* a riser is lifter-authored, and vice versa.
  const authorRole = role === 'riser' ? 'lifter' : 'riser';
  const [row] = await db
    .select({ avgRating: avg(sessionFeedback.rating) })
    .from(sessionFeedback)
    .where(and(eq(sessionFeedback.subject_id, userId), eq(sessionFeedback.author_role, authorRole)));
  return row?.avgRating !== null && row?.avgRating !== undefined ? Number(row.avgRating) : null;
}

/** Computes a user's reputation score for one role, fresh from source data —
 * never incremented, so it can't drift. Below the configured minimum session
 * count, returns the cold-start shape rather than a zero/fabricated score. */
export async function computeReputationScore(userId: string, role: ReliabilityRole): Promise<ReputationScore> {
  const db = getDb();
  const config = await loadConfig();

  const sessionIdColumn = role === 'riser' ? sessions.riser_id : sessions.lifter_id;
  const [{ sessionsCounted }] = await db
    .select({ sessionsCounted: count() })
    .from(sessions)
    .where(and(eq(sessionIdColumn, userId), eq(sessions.status, 'COMPLETED')));

  if (sessionsCounted < config.min_sessions_for_score) {
    return { score: null, status: 'insufficient_data', sessions_counted: sessionsCounted, reliability_score: null };
  }

  const events = await loadReliabilityCounts(userId, role);
  const reliabilityScore = Math.max(
    0,
    100 -
      events.no_show * config.no_show_penalty -
      events.late_join * config.late_join_penalty -
      events.cancellation * config.cancellation_penalty,
  );

  const avgRating = await loadAverageRating(userId, role);
  let finalScore: number;
  if (avgRating === null) {
    // No feedback ever left — reliability is the only signal we have.
    finalScore = reliabilityScore;
  } else {
    const feedbackScore = (avgRating / 5) * 100;
    const weight = config.reliability_weight_pct / 100;
    finalScore = reliabilityScore * weight + feedbackScore * (1 - weight);
  }

  return {
    score: Math.round(finalScore),
    status: 'scored',
    sessions_counted: sessionsCounted,
    reliability_score: Math.round(reliabilityScore),
  };
}

// ── Admin: scoring weights (single row, seeded by migration 0028) ──────────────

export async function getReputationConfig(): Promise<typeof reputationConfig.$inferSelect> {
  const db = getDb();
  const [row] = await db.select().from(reputationConfig).limit(1);
  if (!row) throw new Error('reputation_config_missing');
  return row;
}

export async function updateReputationConfig(
  input: Omit<typeof reputationConfig.$inferInsert, 'id' | 'updated_at'>,
): Promise<typeof reputationConfig.$inferSelect> {
  const db = getDb();
  const existing = await getReputationConfig();
  const [updated] = await db
    .update(reputationConfig)
    .set({ ...input, updated_at: new Date() })
    .where(eq(reputationConfig.id, existing.id))
    .returning();
  return updated!;
}

/** Recomputes and caches a user's reputation score for one role onto
 * `profiles` (mirrors rating_avg's "always recompute fresh" discipline).
 * Call after every contributing write: feedback submit, cancellation, and the
 * reliability worker's no-show/late-join sweep. */
export async function refreshReputationScore(userId: string, role: ReliabilityRole): Promise<void> {
  const result = await computeReputationScore(userId, role);
  const db = getDb();
  const values =
    role === 'lifter'
      ? {
          lifter_reputation_score: result.score,
          lifter_reputation_status: result.status,
          lifter_reliability_score: result.reliability_score,
        }
      : {
          riser_reputation_score: result.score,
          riser_reputation_status: result.status,
          riser_reliability_score: result.reliability_score,
        };
  await db.update(profiles).set(values).where(eq(profiles.user_id, userId));
}
