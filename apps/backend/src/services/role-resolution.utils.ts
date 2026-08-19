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
  target: ResolvedLevelDTO | null;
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

export function shouldReusePersistedRoleResolution(
  inputHash: string,
  meta:
    | {
        current?: { inputHash?: string };
        target?: { inputHash?: string };
      }
    | null
    | undefined,
  resolveTarget: boolean,
): boolean {
  if (!meta?.current || meta.current.inputHash !== inputHash) {
    return false;
  }
  if (!resolveTarget) {
    return true;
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
