/** Peer (Riser-to-Riser) matching v1 default weights — a distinct model from
 * MATCH_WEIGHTS (Riser-to-Lifter): there's no "target track" to climb toward,
 * so relevance is shared skills + how close two Risers are in career stage,
 * not skill coverage against a gap. */
export const PEER_MATCH_WEIGHTS = {
  wSkillOverlap: 0.5,
  wStageProximity: 0.3,
  wIndustryMatch: 0.2,
} as const;

/** Symmetric stage-proximity bands, keyed by |ordinal distance| on the same
 * track (0 = same level, 1 = one level apart, etc.); a different track entirely
 * is scored like a distance-3+ peer — still worth surfacing (cross-functional
 * peers have value) but never as strong a match as same-track proximity. */
export const PEER_STAGE_PROXIMITY_BANDS = {
  sameLevel: 1.0,
  oneLevelApart: 0.7,
  twoLevelsApart: 0.4,
  distant: 0.2,
  unknown: 0.3,
} as const;

export const PEER_MATCH_CACHE_MAX_ENTRIES = 200;
export const PEER_MATCH_CACHE_TTL_SECONDS = 24 * 60 * 60; // 1 day, matches roi-cache.ts's convention
