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

export function scoreLifterWithinTier(
  covered: number,
  needed: number,
  journeyFit: number,
  hasReputation: boolean,
  reputationScore = 0,
  reliabilityScore = 0,
): number {
  const skillPart = skillCoverageScore(covered, needed);
  let wSkill: number = MATCH_WEIGHTS.wSkill;
  let wJourney: number = MATCH_WEIGHTS.wJourney;
  let wRep: number = MATCH_WEIGHTS.wRep;
  let wRel: number = MATCH_WEIGHTS.wRel;

  if (!hasReputation) {
    wSkill += wRep + wRel;
    wRep = 0;
    wRel = 0;
  }

  const total = wSkill + wJourney + wRep + wRel;
  const raw =
    (wSkill / total) * skillPart +
    (wJourney / total) * journeyFit +
    (wRep / total) * (reputationScore / 100) +
    (wRel / total) * (reliabilityScore / 100);
  return Math.round(Math.min(100, Math.max(0, raw * 100)));
}
