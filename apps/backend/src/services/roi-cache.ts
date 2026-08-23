import { getRedisClient } from '../lib/redis';
import { publishTrajectoryUpd } from './trajectory-redis';
import { completedMilestoneValueInr, thisMonthValueInr } from './roi-formula';
import type { trajectoryMilestones } from '../db/schema';

type MilestoneRow = typeof trajectoryMilestones.$inferSelect;

/**
 * Cached ROI is a write-through accelerator refreshed whenever a milestone's
 * status changes (see patchMilestone). It holds only the two figures the
 * dashboard ROI card needs; the full breakdown/history is still computed fresh
 * by getRoi(). The TTL is a safety net — any consumer must fall back to a live
 * recompute on a miss.
 */
const ROI_CACHE_TTL_SECONDS = 24 * 60 * 60; // 1 day

export function roiCacheKey(userId: string): string {
  return `roi:cache:${userId}`;
}

/**
 * Mirrors the dashboard ROI card (dashRoiSummarySchema). sessions/stage value
 * is 0 today (pending the formula sign-off), so `milestoneContributionInr`
 * equals `totalValueInr` for now — both are kept explicit so the frontend never
 * has to assume the split.
 */
export type RoiCacheRecord = {
  totalValueInr: number;
  thisMonthInr: number;
  milestoneContributionInr: number;
  sessionsContributionInr: number;
  updatedAt: string;
};

export async function readRoiCache(
  userId: string,
): Promise<RoiCacheRecord | null> {
  const raw = await getRedisClient().get(roiCacheKey(userId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as RoiCacheRecord;
  } catch {
    return null;
  }
}

/**
 * The shared "career value totals" computation — used both to refresh the
 * cache on a milestone change (recalculateAndCacheRoi) and to prime it on a
 * cold read (primeRoiCache). sessions/stage value is 0 today, so total ==
 * milestone contribution.
 */
function computeRoiCacheTotals(
  milestones: MilestoneRow[],
  now: Date,
): Omit<RoiCacheRecord, 'updatedAt'> {
  const milestoneContributionInr = completedMilestoneValueInr(milestones);
  const sessionsContributionInr = 0;
  return {
    totalValueInr: milestoneContributionInr + sessionsContributionInr,
    thisMonthInr: thisMonthValueInr(milestones, now),
    milestoneContributionInr,
    sessionsContributionInr,
  };
}

async function writeRoiCache(
  userId: string,
  record: RoiCacheRecord,
): Promise<void> {
  await getRedisClient().set(
    roiCacheKey(userId),
    JSON.stringify(record),
    'EX',
    ROI_CACHE_TTL_SECONDS,
  );
}

/**
 * Recompute total career value from the user's milestones, refresh the Redis
 * ROI cache, and — only when the total actually changed — emit a `roi_updated`
 * SSE event so the dashboard ROI card refreshes live without a page reload.
 *
 * `totalCareerValueInr` is THE shared "career value" definition from roi-formula
 * (sum of value across completed milestones). `now` is injected for tests.
 *
 * Returns the new record, plus whether it changed since the last cache write.
 */
export async function recalculateAndCacheRoi(
  userId: string,
  milestones: MilestoneRow[],
  now: Date = new Date(),
): Promise<{ record: RoiCacheRecord; changed: boolean }> {
  const record: RoiCacheRecord = {
    ...computeRoiCacheTotals(milestones, now),
    updatedAt: now.toISOString(),
  };

  const previous = await readRoiCache(userId);
  const changed =
    !previous || previous.totalValueInr !== record.totalValueInr;

  // Nothing changed → leave the existing cache/TTL alone and stay silent.
  if (!changed) return { record, changed: false };

  await writeRoiCache(userId, record);

  await publishTrajectoryUpd(userId, {
    type: 'roi_updated',
    totalValueInr: record.totalValueInr,
    thisMonthInr: record.thisMonthInr,
    milestoneContributionInr: record.milestoneContributionInr,
    sessionsContributionInr: record.sessionsContributionInr,
  });

  return { record, changed: true };
}

/**
 * Write-through helper for the getRoi() read path: primes the cache with a
 * freshly computed totals record on a cache miss, so the next read hits the
 * cache. Deliberately does NOT emit `roi_updated` — that event is reserved for
 * a genuine value change (see recalculateAndCacheRoi), not for a plain read
 * warming an empty cache.
 */
export async function primeRoiCache(
  userId: string,
  milestones: MilestoneRow[],
  now: Date = new Date(),
): Promise<RoiCacheRecord> {
  const record: RoiCacheRecord = {
    ...computeRoiCacheTotals(milestones, now),
    updatedAt: now.toISOString(),
  };
  await writeRoiCache(userId, record);
  return record;
}
