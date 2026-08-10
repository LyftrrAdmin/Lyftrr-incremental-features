import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  MATCH_TOP_N,
  RISER_MATCH_CACHE_MAX_ENTRIES,
  RISER_MATCH_CACHE_TTL_SECONDS,
} from '@lyftrr/constants';
import { getDb } from '../db';
import {
  lifterMatchIndex,
  lifterSkills,
  profiles,
  serviceOfferings,
  users,
  verificationStatus,
  type RoleResolutionLegMeta,
  type RoleResolutionMeta,
} from '../db/schema';
import { getResolvedLevelFromMeta } from './role-resolution.utils';
import {
  computeJourneyFit,
  scoreLifterWithinTier,
  ratingAvgToScore100,
  type LifterMatchContext,
  type ScoredLifter,
} from './lifter-match.utils';
import { getRedisClient } from '../lib/redis';

export function riserMatchCacheKey(riserId: string): string {
  return `riser:${riserId}:lifter_scores`;
}

export type { LifterMatchContext, ScoredLifter } from './lifter-match.utils';
export { computeJourneyFit, scoreLifterWithinTier } from './lifter-match.utils';

export async function recommendLiftersForSkills(
  ctx: LifterMatchContext,
  excludeUserId?: string,
  topN = MATCH_TOP_N,
): Promise<ScoredLifter[]> {
  const needed = [...new Set(ctx.neededSkillKeys.filter(Boolean))];
  if (needed.length === 0) return [];

  const db = getDb();
  const lifterFilter = excludeUserId
    ? and(
        inArray(users.user_type, ['lifter', 'both']),
        sql`${users.id} <> ${excludeUserId}`,
      )
    : inArray(users.user_type, ['lifter', 'both']);

  const candidateRows = await db
    .select({
      lifterId: lifterSkills.lifter_id,
      skillKey: lifterSkills.skill_key,
      meta: profiles.role_resolution_meta,
      ratingAvg: profiles.rating_avg,
      reliabilityScore: profiles.lifter_reliability_score,
    })
    .from(lifterSkills)
    .innerJoin(users, eq(users.id, lifterSkills.lifter_id))
    .innerJoin(profiles, eq(profiles.user_id, users.id))
    .innerJoin(
      verificationStatus,
      and(
        eq(verificationStatus.user_id, users.id),
        eq(verificationStatus.status, 'approved'),
      ),
    )
    .innerJoin(
      serviceOfferings,
      and(
        eq(serviceOfferings.lifter_id, users.id),
        eq(serviceOfferings.is_active, true),
      ),
    )
    .where(and(inArray(lifterSkills.skill_key, needed), lifterFilter));

  const neededSet = new Set(needed);
  const byLifter = new Map<
    string,
    {
      skills: Set<string>;
      meta: RoleResolutionMeta | null;
      ratingScore: number | null;
      reliabilityScore: number | null;
    }
  >();
  for (const row of candidateRows) {
    let entry = byLifter.get(row.lifterId);
    if (!entry) {
      entry = {
        skills: new Set<string>(),
        meta: row.meta as RoleResolutionMeta | null,
        ratingScore: ratingAvgToScore100(row.ratingAvg),
        reliabilityScore: row.reliabilityScore,
      };
      byLifter.set(row.lifterId, entry);
    }
    if (neededSet.has(row.skillKey)) {
      entry.skills.add(row.skillKey);
    }
  }

  const neededCount = needed.length;
  const scored: ScoredLifter[] = [];
  for (const [lifterId, entry] of byLifter) {
    const covered = entry.skills.size;
    if (covered <= 0) continue;
    const lifterLeg = getResolvedLevelFromMeta(entry.meta, 'current');
    const journeyFit = computeJourneyFit(lifterLeg, ctx);
    const score = scoreLifterWithinTier(
      covered,
      neededCount,
      journeyFit,
      entry.ratingScore,
      entry.reliabilityScore,
    );
    scored.push({
      lifterId,
      score,
      coverageTier: covered,
      coveredCount: covered,
      journeyFit,
      explanation: `Covers ${covered}/${neededCount} skills · journey fit ${journeyFit.toFixed(1)}`,
    });
  }

  scored.sort((a, b) => {
    if (b.coverageTier !== a.coverageTier)
      return b.coverageTier - a.coverageTier;
    return b.score - a.score;
  });

  return scored.slice(0, topN);
}

/**
 * Scores an exact, already-known list of Lifter IDs against a Riser — for a page of
 * already-fetched/filtered/sorted/paginated cards, not for discovering candidates.
 * Unlike `matchScoreForLifter`, this never routes through `recommendLiftersForSkills`'s
 * rank-everyone-then-truncate-to-MATCH_TOP_N path, so it can't silently drop a real
 * score just because a Lifter didn't make an arbitrary top-N cut (DRIFT-022), and it
 * only ever queries for the given `lifterIds`, not the entire eligible population.
 */
export async function matchScoresForLifters(
  riserId: string,
  lifterIds: string[],
): Promise<Map<string, number | null>> {
  const result = new Map<string, number | null>();
  if (lifterIds.length === 0) return result;

  const db = getDb();
  const [riserProfile] = await db
    .select({ meta: profiles.role_resolution_meta, skills: profiles.skills })
    .from(profiles)
    .where(eq(profiles.user_id, riserId))
    .limit(1);
  if (!riserProfile) {
    for (const id of lifterIds) result.set(id, null);
    return result;
  }

  const meta = riserProfile.meta as RoleResolutionMeta | null;
  // Slice-then-dedupe, matching matchScoreForLifter/recommendLiftersForSkills exactly —
  // NOT dedupe-then-slice, which would silently consider more/different skills whenever
  // the riser's raw skills array has a duplicate within its first 5 entries.
  const needed = [
    ...new Set(
      ((riserProfile.skills as string[] | null) ?? [])
        .slice(0, 5)
        .filter(Boolean),
    ),
  ];
  if (needed.length === 0) {
    for (const id of lifterIds) result.set(id, null);
    return result;
  }

  const ctx: LifterMatchContext = {
    riserCurrent: getResolvedLevelFromMeta(meta, 'current'),
    riserTarget: getResolvedLevelFromMeta(meta, 'target'),
    neededSkillKeys: needed,
  };

  // Scoped to exactly the given lifterIds — bounded by page size, not total Lifter
  // count. Eligibility (verified, has a bookable offering) was already decided by the
  // caller's own query before these IDs were ever selected; this only scores them.
  const candidateRows = await db
    .select({
      lifterId: lifterSkills.lifter_id,
      skillKey: lifterSkills.skill_key,
      meta: profiles.role_resolution_meta,
      ratingAvg: profiles.rating_avg,
      reliabilityScore: profiles.lifter_reliability_score,
    })
    .from(lifterSkills)
    .innerJoin(profiles, eq(profiles.user_id, lifterSkills.lifter_id))
    .where(
      and(
        inArray(lifterSkills.skill_key, needed),
        inArray(lifterSkills.lifter_id, lifterIds),
      ),
    );

  const neededSet = new Set(needed);
  const byLifter = new Map<
    string,
    {
      skills: Set<string>;
      meta: RoleResolutionMeta | null;
      ratingScore: number | null;
      reliabilityScore: number | null;
    }
  >();
  for (const row of candidateRows) {
    let entry = byLifter.get(row.lifterId);
    if (!entry) {
      entry = {
        skills: new Set<string>(),
        meta: row.meta as RoleResolutionMeta | null,
        ratingScore: ratingAvgToScore100(row.ratingAvg),
        reliabilityScore: row.reliabilityScore,
      };
      byLifter.set(row.lifterId, entry);
    }
    if (neededSet.has(row.skillKey)) entry.skills.add(row.skillKey);
  }

  for (const lifterId of lifterIds) {
    const entry = byLifter.get(lifterId);
    if (!entry || entry.skills.size <= 0) {
      result.set(lifterId, null);
      continue;
    }
    const journeyFit = computeJourneyFit(
      getResolvedLevelFromMeta(entry.meta, 'current'),
      ctx,
    );
    const score = scoreLifterWithinTier(
      entry.skills.size,
      needed.length,
      journeyFit,
      entry.ratingScore,
      entry.reliabilityScore,
    );
    result.set(lifterId, score);
  }

  return result;
}

export async function matchScoreForLifter(
  riserId: string,
  lifterId: string,
  neededSkillKeys: string[],
): Promise<number | null> {
  const hit = await scoredMatchForLifter(riserId, lifterId, neededSkillKeys);
  return hit?.score ?? null;
}

export type LifterMatchDetail = {
  score: number;
  coveredSkills: string[];
  neededCount: number;
  journeyFit: number;
  lifterCurrentTitle: string | null;
};

/**
 * Skill/journey match detail for exactly one known (riser, lifter) pair — e.g. a Riser
 * viewing a specific Lifter's profile page. Same "targeted lookup, not discovery" shape
 * as matchScoresForLifters (never routes through recommendLiftersForSkills' top-N cut,
 * so it can't drop a real match just because this Lifter isn't in some arbitrary
 * top-20 — DRIFT-022), but additionally surfaces the actual matched skill keys and the
 * Lifter's resolved current-level title, which the bare-number/cache-oriented siblings
 * don't expose — needed to explain *why* the pair matched, not just show a percentage.
 * Returns null when the Riser has no stored skills, or this Lifter covers none of them
 * (no meaningful signal to show).
 */
export async function matchDetailForLifter(
  riserId: string,
  lifterId: string,
): Promise<LifterMatchDetail | null> {
  const db = getDb();
  const [riserProfile] = await db
    .select({ meta: profiles.role_resolution_meta, skills: profiles.skills })
    .from(profiles)
    .where(eq(profiles.user_id, riserId))
    .limit(1);
  if (!riserProfile) return null;

  // Same slice-then-dedupe convention as matchScoresForLifters — the riser's
  // stated skills stand in for "what they need" outside a specific search query.
  const needed = [
    ...new Set(
      ((riserProfile.skills as string[] | null) ?? []).slice(0, 5).filter(Boolean),
    ),
  ];
  if (needed.length === 0) return null;

  const lifterRows = await db
    .select({
      skillKey: lifterSkills.skill_key,
      meta: profiles.role_resolution_meta,
      ratingAvg: profiles.rating_avg,
      reliabilityScore: profiles.lifter_reliability_score,
    })
    .from(lifterSkills)
    .innerJoin(profiles, eq(profiles.user_id, lifterSkills.lifter_id))
    .where(
      and(inArray(lifterSkills.skill_key, needed), eq(lifterSkills.lifter_id, lifterId)),
    );
  if (lifterRows.length === 0) return null;

  const coveredSkills = [...new Set(lifterRows.map((r) => r.skillKey))];
  const { meta: lifterMetaRaw, ratingAvg, reliabilityScore } = lifterRows[0]!;
  const lifterMeta = lifterMetaRaw as RoleResolutionMeta | null;

  const riserMeta = riserProfile.meta as RoleResolutionMeta | null;
  const ctx: LifterMatchContext = {
    riserCurrent: getResolvedLevelFromMeta(riserMeta, 'current'),
    riserTarget: getResolvedLevelFromMeta(riserMeta, 'target'),
    neededSkillKeys: needed,
  };
  const lifterCurrentLeg = getResolvedLevelFromMeta(lifterMeta, 'current');
  const journeyFit = computeJourneyFit(lifterCurrentLeg, ctx);
  // Same weighting inputs as matchScoresForLifters, so this Lifter's % matches
  // whatever the Connect list already shows for the same (riser, lifter) pair.
  const score = scoreLifterWithinTier(
    coveredSkills.length,
    needed.length,
    journeyFit,
    ratingAvgToScore100(ratingAvg),
    reliabilityScore,
  );

  return {
    score,
    coveredSkills,
    neededCount: needed.length,
    journeyFit,
    lifterCurrentTitle: lifterCurrentLeg?.canonicalTitle ?? null,
  };
}

/**
 * Same lookup as matchScoreForLifter but returns the full ScoredLifter (score +
 * explanation + signal breakdown), not just the bare number — used where the
 * caller needs to show *why* a match scored the way it did (e.g. a Lifter's
 * pending session requests), not just the number.
 */
export async function scoredMatchForLifter(
  riserId: string,
  lifterId: string,
  neededSkillKeys: string[],
): Promise<ScoredLifter | null> {
  const db = getDb();
  const [riserProfile] = await db
    .select({ meta: profiles.role_resolution_meta, skills: profiles.skills })
    .from(profiles)
    .where(eq(profiles.user_id, riserId))
    .limit(1);
  if (!riserProfile) return null;

  const meta = riserProfile.meta as RoleResolutionMeta | null;
  const skills =
    neededSkillKeys.length > 0
      ? neededSkillKeys
      : ((riserProfile.skills as string[] | null) ?? []);

  const ranked = await recommendLiftersForSkills(
    {
      riserCurrent: getResolvedLevelFromMeta(meta, 'current'),
      riserTarget: getResolvedLevelFromMeta(meta, 'target'),
      neededSkillKeys: skills.slice(0, 5),
    },
    riserId,
    MATCH_TOP_N,
  );
  return ranked.find((r) => r.lifterId === lifterId) ?? null;
}

/**
 * Builds/refreshes a Riser's full match-score cache in Redis (a ZSET, member =
 * lifter_id, score = match score) — the "cold build" step for the relevance-sort
 * cache (see DRIFT-024's addendum in the command-center drift log). Reads
 * `lifter_match_index` (a GIN-indexed array-overlap query, not the old multi-table
 * join), so this is cheap even at the full eligible population's scale. Meant to run
 * as a background job (see workers/lifter-match-cache.queue.ts), not inline in a
 * request — `getLifters()` falls back to its own live query while this runs.
 *
 * Returns the number of Lifters scored (0 if the Riser has no stated skills — nothing
 * to cache; `getLifters()` already falls back to rating-sort in that case).
 */
export async function buildRiserMatchCache(riserId: string): Promise<number> {
  const db = getDb();
  const redis = getRedisClient();
  const cacheKey = riserMatchCacheKey(riserId);

  const [riserProfile] = await db
    .select({ meta: profiles.role_resolution_meta, skills: profiles.skills })
    .from(profiles)
    .where(eq(profiles.user_id, riserId))
    .limit(1);

  // Slice-then-dedupe, matching matchScoresForLifters/matchScoreForLifter exactly.
  const needed = riserProfile
    ? [
        ...new Set(
          ((riserProfile.skills as string[] | null) ?? [])
            .slice(0, 5)
            .filter(Boolean),
        ),
      ]
    : [];

  if (needed.length === 0) {
    await redis.del(cacheKey);
    return 0;
  }

  const riserCtx: LifterMatchContext = {
    riserCurrent: getResolvedLevelFromMeta(
      riserProfile!.meta as RoleResolutionMeta | null,
      'current',
    ),
    riserTarget: getResolvedLevelFromMeta(
      riserProfile!.meta as RoleResolutionMeta | null,
      'target',
    ),
    neededSkillKeys: needed,
  };

  const candidates = await db
    .select({
      lifterId: lifterMatchIndex.lifter_id,
      skillKeys: lifterMatchIndex.skill_keys,
      trackId: lifterMatchIndex.track_id,
      ordinal: lifterMatchIndex.ordinal,
      ratingScore: lifterMatchIndex.rating_score,
      reliabilityScore: lifterMatchIndex.reliability_score,
    })
    .from(lifterMatchIndex)
    .where(
      and(
        eq(lifterMatchIndex.is_bookable, true),
        sql`${lifterMatchIndex.skill_keys} && ARRAY[${sql.join(
          needed.map((skillKey) => sql`${skillKey}`),
          sql`, `,
        )}]::text[]`,
      ),
    );

  const neededSet = new Set(needed);
  const scored: { lifterId: string; score: number }[] = [];
  for (const c of candidates) {
    const covered = c.skillKeys.filter((k) => neededSet.has(k)).length;
    if (covered <= 0) continue;
    const lifterLeg: RoleResolutionLegMeta | undefined =
      c.trackId && c.ordinal !== null
        ? {
            levelId: `${c.trackId}.l${c.ordinal}`,
            trackId: c.trackId,
            ordinal: c.ordinal,
            canonicalTitle: '',
            confidence: 'high',
            method: 'lifter_match_index',
            score: 100,
            resolvedAt: new Date(0).toISOString(),
            inputHash: '',
          }
        : undefined;
    const journeyFit = computeJourneyFit(lifterLeg, riserCtx);
    const score = scoreLifterWithinTier(
      covered,
      needed.length,
      journeyFit,
      c.ratingScore,
      c.reliabilityScore,
    );
    scored.push({ lifterId: c.lifterId, score });
  }

  // Cache only the top N by score, not the entire matching population — bounds
  // per-Riser cache size to a fixed constant regardless of total Lifter count (a
  // Riser's cache would otherwise grow with the platform's Lifter population, not
  // stay fixed — measured ~230KB/Riser at 20,000 Lifters, which would scale to
  // ~11.5MB/Riser at 1,000,000). A Riser paging past the cap already falls through
  // to getLifters()'s existing zero-overlap-tail fallback (rating-ordered,
  // match_score: null) — that path is already generic over "why did the ZSET run
  // out," so it needs no changes here.
  scored.sort((a, b) => b.score - a.score);
  const topScored = scored.slice(0, RISER_MATCH_CACHE_MAX_ENTRIES);
  const zaddArgs: (string | number)[] = topScored.flatMap((s) => [s.score, s.lifterId]);

  // Not wrapped in a Redis transaction — a concurrent read landing in the brief
  // window between DEL and ZADD just sees a cache miss and falls back to the live
  // query, same as any other miss. A safe degradation, not a correctness bug.
  await redis.del(cacheKey);
  if (zaddArgs.length > 0) {
    await redis.zadd(cacheKey, ...zaddArgs);
    // TTL bounds staleness from Lifter-side changes (skills/verification/offerings)
    // that don't trigger this Riser's own cache invalidation, and lets caches for
    // Risers who've stopped browsing evict naturally instead of sitting in Redis
    // forever. Matches this codebase's existing cache-TTL convention (roi-cache.ts).
    await redis.expire(cacheKey, RISER_MATCH_CACHE_TTL_SECONDS);
  }
  return zaddArgs.length / 2;
}
