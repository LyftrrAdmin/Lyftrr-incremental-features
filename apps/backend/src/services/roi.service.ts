import { asc, eq } from 'drizzle-orm';
import { getDb } from '../db';
import { careerTrajectories, trajectoryMilestones } from '../db/schema';
import { formatMilestoneId } from '../lib/trajectory-ids';
import { hasFeature } from '../lib/plan-features';
import { planSlugSchema, type PlanSlug } from '../contracts/trajectory';
import type {
  RoiBreakdownItem,
  RoiHistoryItem,
  RoiResponse,
} from '../contracts/roi';
import {
  completedMilestoneValueInr,
  completedMilestonesInHistoryWindow,
  milestoneValueInr,
  previousMonthValueInr,
  thisMonthValueInr,
} from './roi-formula';
import { primeRoiCache, readRoiCache, type RoiCacheRecord } from './roi-cache';

type MilestoneRow = typeof trajectoryMilestones.$inferSelect;

const BREAKDOWN_LABELS = {
  milestone: 'Milestone Completions',
  session: 'Session Outcomes',
  stage: 'Stage Progression',
} as const;

/**
 * NOTE on history accuracy: completion time is read from `milestone.updated_at`,
 * which is mutable — any later edit to a completed milestone moves the
 * timestamp. History and period-comparison are therefore approximate until an
 * append-only value ledger exists (deferred). See roi-formula.ts for the
 * value-side caveats (sessions/stage at 0 pending Santosh sign-off) and the
 * day-bucketing rules for the 90-day history series.
 */

/**
 * Pure builder — exported for unit tests. `now` is injected for determinism.
 *
 * `cachedTotals`, when provided (a Redis ROI-cache hit), supplies the four
 * top-line figures instead of recomputing them from `milestones` — the
 * breakdown/history/period-comparison are still built fresh from `milestones`
 * either way (see roi-cache.ts's module comment: the cache is only ever a
 * totals accelerator, never a stand-in for the full detail).
 */
export function buildRoiPayload(input: {
  milestones: MilestoneRow[];
  plan: PlanSlug;
  now: Date;
  cachedTotals?: RoiCacheRecord;
  // Pre-computed by the caller via lib/plan-features.ts's hasFeature() —
  // kept as an explicit input rather than derived in here from `plan` so
  // this stays a pure, synchronous, unit-testable builder (per its own
  // module comment) instead of reaching into Redis/DB for a feature check.
  isGated: boolean;
}): RoiResponse {
  const { milestones, plan, now, cachedTotals, isGated } = input;

  // Every monetary figure routes through roi-formula, unless a cache hit
  // already supplies it. sessions/stage are 0 today.
  const milestoneContributionInr =
    cachedTotals?.milestoneContributionInr ??
    completedMilestoneValueInr(milestones);
  const sessionsContributionInr = cachedTotals?.sessionsContributionInr ?? 0;
  const stageContributionInr = 0;
  const totalValueInr =
    cachedTotals?.totalValueInr ??
    milestoneContributionInr + sessionsContributionInr + stageContributionInr;

  const currentInr = cachedTotals?.thisMonthInr ?? thisMonthValueInr(milestones, now);
  const previousInr = previousMonthValueInr(milestones, now);
  const deltaInr = currentInr - previousInr;

  // discover sees only the total — everything else is redacted server-side
  // (the W22 breakdown/history/charts are a paid feature).
  if (isGated) {
    return {
      plan,
      currency: 'INR',
      isGated: true,
      totalValueInr,
      thisMonthInr: 0,
      milestoneContributionInr: 0,
      sessionsContributionInr: 0,
      stageContributionInr: 0,
      breakdown: [],
      history: [],
      periodComparison: null,
    };
  }

  // All three source rows are present so the frontend renders the full layout;
  // session/stage sit at 0 until their value source lands.
  const breakdown: RoiBreakdownItem[] = [
    {
      source: 'milestone',
      label: BREAKDOWN_LABELS.milestone,
      valueInr: milestoneContributionInr,
    },
    {
      source: 'session',
      label: BREAKDOWN_LABELS.session,
      valueInr: sessionsContributionInr,
    },
    {
      source: 'stage',
      label: BREAKDOWN_LABELS.stage,
      valueInr: stageContributionInr,
    },
  ];

  // Value-history timeline, limited to the last 90 days, newest first. Only
  // milestone events are data-backed today; session/stage events are deferred.
  const history: RoiHistoryItem[] = completedMilestonesInHistoryWindow(
    milestones,
    now,
  ).map((m) => ({
    id: formatMilestoneId(m.id),
    date: m.updated_at.toISOString(),
    label: m.name,
    source: 'milestone' as const,
    valueInr: milestoneValueInr(m),
  }));

  return {
    plan,
    currency: 'INR',
    isGated: false,
    totalValueInr,
    thisMonthInr: currentInr,
    milestoneContributionInr,
    sessionsContributionInr,
    stageContributionInr,
    breakdown,
    history,
    periodComparison: {
      currentInr,
      previousInr,
      deltaInr,
      deltaPct: previousInr > 0 ? Math.round((deltaInr / previousInr) * 100) : null,
    },
  };
}

/**
 * GET /api/users/:id/roi backing query. Returns null (→ 404) until a trajectory
 * has been generated, matching getRoadmap()/loadTrajectoryCards() guards.
 */
export async function getRoi(
  userId: string,
  planInput: string,
): Promise<RoiResponse | null> {
  const db = getDb();
  const planParse = planSlugSchema.safeParse(planInput);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';

  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, userId))
    .limit(1);

  if (!rt) return null;
  if (rt.status !== 'ready' && rt.status !== 'generating') return null;
  if (rt.status === 'generating' && !rt.selected_path_id) return null;

  const milestones = await db
    .select()
    .from(trajectoryMilestones)
    .where(eq(trajectoryMilestones.trajectory_id, rt.id))
    .orderBy(asc(trajectoryMilestones.milestone_order));

  const now = new Date();

  // Check the Redis ROI cache (kept warm by recalculateAndCacheRoi on every
  // milestone status change) before recomputing the top-line totals live. On
  // a miss, prime it so the next read hits the cache (write-through).
  let cachedTotals = await readRoiCache(userId);
  if (!cachedTotals) {
    cachedTotals = await primeRoiCache(userId, milestones, now).catch(
      (err: unknown) => {
        console.warn(
          '[roi-cache] write-through failed for',
          userId,
          (err as Error).message,
        );
        return null;
      },
    );
  }

  return buildRoiPayload({
    milestones,
    plan,
    isGated: !(await hasFeature(plan, 'roiSummary')),
    now,
    cachedTotals: cachedTotals ?? undefined,
  });
}
