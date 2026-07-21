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
