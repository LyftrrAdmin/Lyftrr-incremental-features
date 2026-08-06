import { PEER_MATCH_WEIGHTS, PEER_STAGE_PROXIMITY_BANDS } from '@lyftrr/constants';
import type { RoleResolutionLegMeta } from '../db/schema/profiles';

/** Jaccard similarity of two skill-key sets — 0 when either side has none. */
export function skillOverlapScore(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const s of setA) {
    if (setB.has(s)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Symmetric — how close two Risers are in career stage. Same track: banded by
 * ordinal distance. Different (or unknown) track: a flat, lower-but-nonzero
 * score, since cross-functional peers are still a valid, useful connection. */
export function stageProximityScore(
  a: RoleResolutionLegMeta | undefined,
  b: RoleResolutionLegMeta | undefined,
): number {
  if (!a || !b) return PEER_STAGE_PROXIMITY_BANDS.unknown;
  if (a.trackId !== b.trackId) return PEER_STAGE_PROXIMITY_BANDS.distant;

  const distance = Math.abs(a.ordinal - b.ordinal);
  if (distance === 0) return PEER_STAGE_PROXIMITY_BANDS.sameLevel;
  if (distance === 1) return PEER_STAGE_PROXIMITY_BANDS.oneLevelApart;
  if (distance === 2) return PEER_STAGE_PROXIMITY_BANDS.twoLevelsApart;
  return PEER_STAGE_PROXIMITY_BANDS.distant;
}

export interface PeerMatchInput {
  skillsA:    string[];
  skillsB:    string[];
  stageA:     RoleResolutionLegMeta | undefined;
  stageB:     RoleResolutionLegMeta | undefined;
  industryA:  string | null;
  industryB:  string | null;
}

/** 0-100 compatibility score between two Risers. */
export function scorePeerMatch(input: PeerMatchInput): number {
  const skill = skillOverlapScore(input.skillsA, input.skillsB);
  const stage = stageProximityScore(input.stageA, input.stageB);
  const industry =
    input.industryA !== null && input.industryA === input.industryB ? 1 : 0;

  const raw =
    PEER_MATCH_WEIGHTS.wSkillOverlap * skill +
    PEER_MATCH_WEIGHTS.wStageProximity * stage +
    PEER_MATCH_WEIGHTS.wIndustryMatch * industry;

  return Math.round(Math.min(100, Math.max(0, raw * 100)));
}
