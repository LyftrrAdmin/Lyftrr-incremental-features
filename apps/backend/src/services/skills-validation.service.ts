import { eq } from 'drizzle-orm';
import type { DrizzleDB } from '../db';
import { skills } from '../db/schema/skills';
import { getRedisClient } from '../lib/redis';
import { getCatalogFromRedis } from './skills-catalog.service';

export const PROFILE_SKILLS_MIN = 3;
export const PROFILE_SKILLS_MAX = 15;

const SKILL_KEY_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

export type ProfileSkillValidationCode =
  | 'invalid_skill_keys'
  | 'too_many_skills'
  | 'too_few_skills'
  | 'skills_catalog_unavailable';

export class ProfileSkillValidationError extends Error {
  readonly code: ProfileSkillValidationCode;
  readonly invalidKeys?: string[];

  constructor(
    code: ProfileSkillValidationCode,
    message: string,
    invalidKeys?: string[],
  ) {
    super(message);
    this.name = 'ProfileSkillValidationError';
    this.code = code;
    this.invalidKeys = invalidKeys;
  }
}

export async function getActiveSkillKeySet(db: DrizzleDB): Promise<Set<string>> {
  try {
    const loaded = await getCatalogFromRedis(getRedisClient());
    if (loaded?.catalog.length) {
      return new Set(loaded.catalog.map((s) => s.key));
    }
  } catch {
    // fall through to DB for write-time validation only
  }

  const rows = await db
    .select({ key: skills.key })
    .from(skills)
    .where(eq(skills.is_active, true));

  if (rows.length === 0) {
    throw new ProfileSkillValidationError(
      'skills_catalog_unavailable',
      'Skills catalog is not available',
    );
  }

  return new Set(rows.map((r) => r.key));
}

export function validateProfileSkillKeysAgainstSet(
  rawKeys: string[],
  activeKeys: Set<string>,
  options: { minCount?: number; maxCount?: number } = {},
): string[] {
  const maxCount = options.maxCount ?? PROFILE_SKILLS_MAX;
  const minCount = options.minCount ?? 0;

  const deduped: string[] = [];
  const seen = new Set<string>();
  const invalidKeys: string[] = [];

  for (const raw of rawKeys) {
    if (typeof raw !== 'string') continue;
    const key = raw.trim().toLowerCase();
    if (!key) continue;

    if (!SKILL_KEY_PATTERN.test(key)) {
      invalidKeys.push(raw);
      continue;
    }

    if (!activeKeys.has(key)) {
      invalidKeys.push(raw);
      continue;
    }

    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(key);
  }

  if (invalidKeys.length > 0) {
    throw new ProfileSkillValidationError(
      'invalid_skill_keys',
      'One or more skills are not in the catalog',
      invalidKeys,
    );
  }

  if (deduped.length > maxCount) {
    throw new ProfileSkillValidationError(
      'too_many_skills',
      `At most ${maxCount} skills are allowed`,
    );
  }

  if (deduped.length < minCount) {
    throw new ProfileSkillValidationError(
      'too_few_skills',
      `At least ${minCount} skills are required`,
    );
  }

  return deduped;
}

export async function validateProfileSkillKeys(
  db: DrizzleDB,
  rawKeys: string[],
  options: { minCount?: number; maxCount?: number } = {},
): Promise<string[]> {
  const activeKeys = await getActiveSkillKeySet(db);
  return validateProfileSkillKeysAgainstSet(rawKeys, activeKeys, options);
}

const DRAFT_SKILL_FIELDS = ['skills', 'current_skills', 'expertise_areas'] as const;

/** Keeps only catalog keys; drops unknown entries (no minimum count). */
export function filterToActiveSkillKeys(
  rawKeys: string[],
  activeKeys: Set<string>,
  maxCount = PROFILE_SKILLS_MAX,
): string[] {
  const deduped: string[] = [];
  const seen = new Set<string>();

  for (const raw of rawKeys) {
    const key = raw.trim().toLowerCase();
    if (!key || !SKILL_KEY_PATTERN.test(key) || !activeKeys.has(key) || seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(key);
    if (deduped.length >= maxCount) break;
  }

  return deduped;
}

/** Strips invalid skill keys from draft payloads (does not enforce minimum count). */
export async function sanitizeDraftSkillFields(
  db: DrizzleDB,
  fieldValues: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  let activeKeys: Set<string>;
  try {
    activeKeys = await getActiveSkillKeySet(db);
  } catch {
    return fieldValues;
  }

  const next = { ...fieldValues };

  for (const field of DRAFT_SKILL_FIELDS) {
    const value = next[field];
    if (!Array.isArray(value)) continue;

    next[field] = filterToActiveSkillKeys(
      value.filter((v): v is string => typeof v === 'string'),
      activeKeys,
    );
  }

  return next;
}
