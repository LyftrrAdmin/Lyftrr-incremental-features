import type { DrizzleDB } from '../db';
import { skills } from '../db/schema/skills';
import { getRedisClient } from '../lib/redis';
import {
  buildSkillLookupFromCatalog,
  getCatalogFromRedis,
  loadCatalogFromDb,
  normalizeLookupToken,
} from './skills-catalog.service';
import { PROFILE_SKILLS_MIN, PROFILE_SKILLS_MAX } from '@lyftrr/constants';

export { PROFILE_SKILLS_MIN, PROFILE_SKILLS_MAX };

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

/**
 * Active catalog keys plus an alias/label → key lookup. The lookup is the SAME
 * one the resume parser uses (``buildSkillLookupFromCatalog`` + global aliases),
 * so "Node.js" / "TypeScript" / "node" resolve identically on every path.
 */
export interface SkillResolver {
  activeKeys: Set<string>;
  lookup: Map<string, string>;
}

export async function getSkillResolver(db: DrizzleDB): Promise<SkillResolver> {
  try {
    const loaded = await getCatalogFromRedis(getRedisClient());
    if (loaded?.catalog.length) {
      return {
        activeKeys: new Set(loaded.catalog.map((s) => s.key)),
        lookup: buildSkillLookupFromCatalog(loaded.catalog),
      };
    }
  } catch {
    // fall through to DB for write-time validation only
  }

  const catalog = await loadCatalogFromDb(db);
  if (catalog.length === 0) {
    throw new ProfileSkillValidationError(
      'skills_catalog_unavailable',
      'Skills catalog is not available',
    );
  }

  return {
    activeKeys: new Set(catalog.map((s) => s.key)),
    lookup: buildSkillLookupFromCatalog(catalog),
  };
}

export async function getActiveSkillKeySet(db: DrizzleDB): Promise<Set<string>> {
  return (await getSkillResolver(db)).activeKeys;
}

/**
 * Maps each raw input to a canonical catalog key via the shared lookup
 * (exact key, case-insensitive label, alias, or global alias). Unresolved
 * inputs are returned unchanged so downstream validation can flag them as
 * ``invalid_skill_keys`` with the original text.
 */
export function resolveSkillInputsToKeys(
  rawInputs: string[],
  resolver: SkillResolver,
): string[] {
  const out: string[] = [];
  for (const raw of rawInputs) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const lowered = trimmed.toLowerCase();
    if (resolver.activeKeys.has(lowered)) {
      out.push(lowered);
      continue;
    }

    const resolved = resolver.lookup.get(normalizeLookupToken(trimmed));
    out.push(resolved ?? trimmed);
  }
  return out;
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
  const resolver = await getSkillResolver(db);
  const resolved = resolveSkillInputsToKeys(rawKeys, resolver);
  return validateProfileSkillKeysAgainstSet(
    resolved,
    resolver.activeKeys,
    options,
  );
}

const MAX_FREE_TEXT_SKILL_LABEL = 60;

/** "Next.js" → "next_js". Null when no valid key can be formed from the text. */
export function slugifySkillKey(raw: string): string | null {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
    .replace(/_+$/g, '');
  return SKILL_KEY_PATTERN.test(slug) ? slug : null;
}

/**
 * Like ``validateProfileSkillKeys`` but free text that doesn't resolve to a
 * verified catalog key is ACCEPTED: it's slugified and inserted into the skills
 * table as ``verified=false`` (excluded from search/recommendations until an
 * admin promotes it). Only text that can't form a valid key at all (e.g. symbols
 * only, or absurdly long) is still rejected as ``invalid_skill_keys``.
 */
export async function resolveOrCreateProfileSkills(
  db: DrizzleDB,
  rawInputs: string[],
  options: { minCount?: number; maxCount?: number } = {},
): Promise<string[]> {
  const maxCount = options.maxCount ?? PROFILE_SKILLS_MAX;
  const minCount = options.minCount ?? 0;

  const resolver = await getSkillResolver(db);
  const resolved = resolveSkillInputsToKeys(rawInputs, resolver);

  const keys: string[] = [];
  const seen = new Set<string>();
  const invalidKeys: string[] = [];
  const toCreate: { key: string; label: string }[] = [];

  for (const entry of resolved) {
    const asKey = entry.trim().toLowerCase();
    if (!asKey) continue;

    if (resolver.activeKeys.has(asKey)) {
      if (!seen.has(asKey)) {
        seen.add(asKey);
        keys.push(asKey);
      }
      continue;
    }

    // Unresolved free text → new unverified skill
    const label = entry.trim();
    const slug = label.length <= MAX_FREE_TEXT_SKILL_LABEL ? slugifySkillKey(label) : null;
    if (!slug) {
      invalidKeys.push(entry);
      continue;
    }
    if (!seen.has(slug)) {
      seen.add(slug);
      keys.push(slug);
      toCreate.push({ key: slug, label });
    }
  }

  if (invalidKeys.length > 0) {
    throw new ProfileSkillValidationError(
      'invalid_skill_keys',
      'One or more skills could not be accepted',
      invalidKeys,
    );
  }

  if (keys.length > maxCount) {
    throw new ProfileSkillValidationError(
      'too_many_skills',
      `At most ${maxCount} skills are allowed`,
    );
  }

  if (keys.length < minCount) {
    throw new ProfileSkillValidationError(
      'too_few_skills',
      `At least ${minCount} skills are required`,
    );
  }

  if (toCreate.length > 0) {
    // Key may already exist as another user's unverified submission — keep theirs.
    await db
      .insert(skills)
      .values(
        toCreate.map(({ key, label }) => ({
          key,
          label,
          category: 'other',
          verified: false,
        })),
      )
      .onConflictDoNothing();
  }

  return keys;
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

/**
 * Sanitizes skill fields in draft payloads (does not enforce minimum count).
 * Catalog entries are canonicalized to keys; free text is KEPT as typed (it
 * becomes an unverified skill at complete-time) as long as it could form a
 * valid key. Only unusable text is dropped.
 */
export async function sanitizeDraftSkillFields(
  db: DrizzleDB,
  fieldValues: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  let resolver: SkillResolver;
  try {
    resolver = await getSkillResolver(db);
  } catch {
    return fieldValues;
  }

  const next = { ...fieldValues };

  for (const field of DRAFT_SKILL_FIELDS) {
    const value = next[field];
    if (!Array.isArray(value)) continue;

    const resolved = resolveSkillInputsToKeys(
      value.filter((v): v is string => typeof v === 'string'),
      resolver,
    );

    const kept: string[] = [];
    const seen = new Set<string>();
    for (const entry of resolved) {
      const asKey = entry.trim().toLowerCase();
      if (resolver.activeKeys.has(asKey)) {
        if (!seen.has(asKey)) {
          seen.add(asKey);
          kept.push(asKey);
        }
        continue;
      }
      const slug = slugifySkillKey(entry);
      if (slug && !seen.has(slug)) {
        seen.add(slug);
        kept.push(entry.trim());
      }
      if (kept.length >= PROFILE_SKILLS_MAX) break;
    }
    next[field] = kept;
  }

  return next;
}
