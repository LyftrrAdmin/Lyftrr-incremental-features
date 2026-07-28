import { JOURNEY_FIT_BANDS, MATCH_WEIGHTS } from '@lyftrr/constants';
import type { RoleResolutionLegMeta } from '../db/schema/profiles';

export type LifterMatchContext = {
  riserCurrent: RoleResolutionLegMeta | undefined;
  riserTarget: RoleResolutionLegMeta | undefined;
  neededSkillKeys: string[];
};

export type ScoredLifter = {
  lifterId: string;
  score: number;
  coverageTier: number;
  coveredCount: number;
  journeyFit: number;
  explanation: string;
};

/** Vertical IC climb journey_fit from persisted ordinals. */
export function computeJourneyFit(
  lifter: RoleResolutionLegMeta | undefined,
  riser: LifterMatchContext,
): number {
  if (!lifter || !riser.riserCurrent || !riser.riserTarget) {
    return JOURNEY_FIT_BANDS.unrelated;
  }

  const isHorizontal = riser.riserCurrent.trackId !== riser.riserTarget.trackId;
  if (isHorizontal) {
    if (lifter.trackId === riser.riserTarget.trackId) {
      if (lifter.ordinal >= riser.riserTarget.ordinal)
        return JOURNEY_FIT_BANDS.reachedTarget;
      if (lifter.ordinal > riser.riserCurrent.ordinal)
        return JOURNEY_FIT_BANDS.aheadNotTarget;
      return JOURNEY_FIT_BANDS.behindOnTrack;
    }
    if (lifter.trackId === riser.riserCurrent.trackId) {
      return JOURNEY_FIT_BANDS.sameOriginPivot;
    }
    return JOURNEY_FIT_BANDS.unrelated;
  }

  if (lifter.trackId !== riser.riserTarget.trackId) {
    return JOURNEY_FIT_BANDS.unrelated;
  }
  if (lifter.ordinal >= riser.riserTarget.ordinal)
    return JOURNEY_FIT_BANDS.reachedTarget;
  if (lifter.ordinal > riser.riserCurrent.ordinal)
    return JOURNEY_FIT_BANDS.aheadNotTarget;
  return JOURNEY_FIT_BANDS.behindOnTrack;
}

function skillCoverageScore(covered: number, needed: number): number {
  if (needed <= 0) return 0;
  return covered / needed;
}

/** profiles.rating_avg is a 1-5 numeric (returned as a string by the pg driver);
 * scoreLifterWithinTier's ratingScore param is 0-100, matching reliability_score's
 * scale. Null (no reviews yet) stays null rather than becoming a fabricated 0. */
export function ratingAvgToScore100(ratingAvg: string | number | null): number | null {
  if (ratingAvg === null) return null;
  return Number(ratingAvg) * 20;
}

/**
 * `ratingScore`/`reliabilityScore` are independent 0-100 signals — `null` when
 * that specific signal has no data yet (e.g. a Lifter with a clean session
 * record but zero reviews still has a real reliability score and a null rating
 * score). Each missing signal folds its weight back into wSkill on its own,
 * rather than being tied to one shared "has reputation" flag, so one signal's
 * absence doesn't zero out the other.
 */
export function scoreLifterWithinTier(
  covered: number,
  needed: number,
  journeyFit: number,
  ratingScore: number | null = null,
  reliabilityScore: number | null = null,
): number {
  const skillPart = skillCoverageScore(covered, needed);
  let wSkill: number = MATCH_WEIGHTS.wSkill;
  const wJourney: number = MATCH_WEIGHTS.wJourney;
  let wRep: number = MATCH_WEIGHTS.wRep;
  let wRel: number = MATCH_WEIGHTS.wRel;

  if (ratingScore === null) {
    wSkill += wRep;
    wRep = 0;
  }
  if (reliabilityScore === null) {
    wSkill += wRel;
    wRel = 0;
  }

  const total = wSkill + wJourney + wRep + wRel;
  const raw =
    (wSkill / total) * skillPart +
    (wJourney / total) * journeyFit +
    (wRep / total) * ((ratingScore ?? 0) / 100) +
    (wRel / total) * ((reliabilityScore ?? 0) / 100);
  return Math.round(Math.min(100, Math.max(0, raw * 100)));
}
