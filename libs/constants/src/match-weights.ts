/** Lifter matching v1 default weights (tunable without ML). */
export const MATCH_WEIGHTS = {
  wSkill: 0.4,
  wJourney: 0.25,
  wRep: 0.2,
  wRel: 0.15,
} as const;

/** journey_fit band values from data-model-lifter-matching.md */
export const JOURNEY_FIT_BANDS = {
  reachedTarget: 1.0,
  aheadNotTarget: 0.6,
  sameOriginPivot: 0.4,
  behindOnTrack: 0.2,
  unrelated: 0.1,
} as const;

export const MATCH_TOP_N = 20;

/** Bounds for buildRiserMatchCache's per-Riser Redis ZSET (connect-lifters.service.ts's
 * relevance-sort cache) — distinct from MATCH_TOP_N above, which is
 * recommendLiftersForSkills()'s own small-widget cutoff for a different feature. */
export const RISER_MATCH_CACHE_MAX_ENTRIES = 500;
export const RISER_MATCH_CACHE_TTL_SECONDS = 24 * 60 * 60; // 1 day, matches roi-cache.ts's convention
