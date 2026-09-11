import { createHash } from 'crypto';
import { EXPERIENCE_BAND_YEARS, type ExperienceBand } from '@lyftrr/types';
import type { profiles } from '../db/schema';

export type ResolvedLevelDTO = {
  level_id: string;
  track_id: string;
  ordinal: number;
  canonical_title: string;
  confidence: 'high' | 'medium' | 'low';
  method: string;
  score: number;
};

export type ResolveProfileRolesResult = {
  current: ResolvedLevelDTO | null;
  /** The trajectory target. Null for an aspirational title, by design. */
  target: ResolvedLevelDTO | null;
  /**
   * The target level the baseline questionnaire asks about. Optional so a
   * response from an AI service that predates phase 3 still parses.
   *
   * Never assign this to `resolved_target_level_id`. The Reality Check scores
   * the user's goal against that column, and this level may be one the AI
   * invented for a title nobody holds.
   */
  questionnaire_target?: ResolvedLevelDTO | null;
};

export type RoleResolutionInput = {
  currentRole: string;
  targetRole: string;
  skillKeys: string[];
  skillProficiency: Record<string, number>;
  yearsExperience: number | null;
  resolveTarget: boolean;
  industry: string;
  professionalFunction: string;
};

type ProfileRow = typeof profiles.$inferSelect;
type UserType = 'riser' | 'lifter' | 'both';

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string =>
      typeof item === 'string' && item.trim().length > 0,
  );
}

export function computeRoleResolutionInputHash(
  input: RoleResolutionInput,
): string {
  const payload = JSON.stringify({
    currentRole: (input.currentRole || '').trim().toLowerCase(),
    targetRole: (input.targetRole || '').trim().toLowerCase(),
    skillKeys: [...input.skillKeys].sort(),
    skillProficiency: input.skillProficiency,
    yearsExperience: input.yearsExperience,
    resolveTarget: input.resolveTarget,
    industry: (input.industry || '').trim().toLowerCase(),
    professionalFunction: (input.professionalFunction || '')
      .trim()
      .toLowerCase(),
  });
  return createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

export function buildRoleResolutionInput(
  profile: ProfileRow,
  userType: UserType,
): RoleResolutionInput {
  const skills = normalizeStringArray(profile.skills);
  const expertise = normalizeStringArray(profile.expertise_areas);
  const isLifterOnly = userType === 'lifter';
  const isBoth = userType === 'both';

  let skillKeys: string[];
  if (isLifterOnly) {
    skillKeys = expertise;
  } else if (isBoth && expertise.length > 0) {
    skillKeys = [...new Set([...skills, ...expertise])];
  } else {
    skillKeys = skills;
  }

  const band = profile.years_experience as ExperienceBand | null;
  const yearsExperience = band ? EXPERIENCE_BAND_YEARS[band] : null;

  return {
    currentRole: profile.current_role ?? '',
    targetRole: profile.target_role ?? '',
    skillKeys,
    skillProficiency: {},
    yearsExperience,
    resolveTarget: userType === 'riser' || userType === 'both',
    industry: profile.industry ?? '',
    professionalFunction: profile.professional_function ?? '',
  };
}

/**
 * May the persisted resolution be reused instead of calling the AI service?
 *
 * `requireQuestionnaireTarget` exists because of a gap that is invisible unless
 * you trace the two populations separately:
 *
 *  - A Riser with an **aspirational** target never had `meta.target` set (the
 *    target leg deliberately does not resolve), so the last clause below
 *    already returns false for them and they re-resolve on every call. They
 *    pick up a questionnaire target on their own, with no model call after the
 *    first, because the alias row written by that first synthesis is the cache.
 *  - A Riser with a **curated** target does have a fresh `meta.target`, so this
 *    function returns true and no AI call is made at all. Without the extra
 *    condition their `questionnaire_target_level_id` would stay null forever,
 *    the pool would fall back to their current role, and the feature would be a
 *    silent no-op for the majority of users. They are also the cheap case: no
 *    synthesis is needed, the resolver just returns the curated level twice.
 *
 * So the caller passes true only when the feature is on **and** the profile
 * actually has a target role. Passing it unconditionally would make every
 * profile in the database stale at once, and each refresh is a request the AI
 * service has to serve.
 */
export function shouldReusePersistedRoleResolution(
  inputHash: string,
  meta:
    | {
        current?: { inputHash?: string };
        target?: { inputHash?: string };
        questionnaireTarget?: { inputHash?: string };
      }
    | null
    | undefined,
  resolveTarget: boolean,
  requireQuestionnaireTarget = false,
): boolean {
  if (!meta?.current || meta.current.inputHash !== inputHash) {
    return false;
  }
  if (!resolveTarget) {
    return true;
  }
  if (
    requireQuestionnaireTarget &&
    !(
      meta.questionnaireTarget &&
      meta.questionnaireTarget.inputHash === inputHash
    )
  ) {
    return false;
  }
  return Boolean(meta.target && meta.target.inputHash === inputHash);
}

export function getResolvedLevelFromMeta(
  meta: import('../db/schema/profiles').RoleResolutionMeta | null | undefined,
  leg: 'current' | 'target',
): import('../db/schema/profiles').RoleResolutionLegMeta | undefined {
  if (!meta) return undefined;
  return leg === 'current' ? meta.current : meta.target;
}
