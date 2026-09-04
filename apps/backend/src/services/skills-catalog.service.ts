import { and, eq } from 'drizzle-orm';
import type Redis from 'ioredis';
import type { DrizzleDB } from '../db';
import { skills, skillsCatalogMeta } from '../db/schema/skills';

export interface CatalogSkill {
  key: string;
  label: string;
  category: string;
  aliases: string[];
}

export interface SkillSearchResult {
  key: string;
  label: string;
  category: string;
}

const META_VERSION_KEY = 'skills:meta:version';
const CATALOG_KEY_PREFIX = 'skills:catalog:v';
const SEARCH_CACHE_PREFIX = 'skills:search:v';
const SEARCH_CACHE_TTL_SEC = 3600;

let l1Cache: { version: number; catalog: CatalogSkill[] } | null = null;

function catalogRedisKey(version: number): string {
  return `${CATALOG_KEY_PREFIX}${version}`;
}

function normalizeQuery(q: string): string {
  // Strips stray punctuation (e.g. a trailing comma leaked from the
  // comma-to-tag input before it's stripped client-side) while keeping
  // spaces intact, since multi-word matches like "product management"
  // depend on them — unlike normalizeLookupToken, which strips spaces too.
  return q
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Canonical token used for alias/label → key resolution (resume + onboarding).
 * `value` is typed as `string` (every real DB/catalog row satisfies that),
 * but callers ultimately source aliases from a Redis-cached JSON blob
 * (getCatalogFromRedis) that isn't schema-validated on read — a malformed or
 * partially-written cache entry could otherwise throw here and take down
 * skill resolution (and onboarding completion) entirely, not just fail to
 * resolve one alias. Guard defensively rather than trust the cache.
 */
export function normalizeLookupToken(value: string): string {
  if (typeof value !== 'string') return '';
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** Extra aliases not stored per skill row (resume + search normalization). */
const GLOBAL_SKILL_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ['node', 'nodejs'],
  ['node js', 'nodejs'],
  ['node.js', 'nodejs'],
  ['reactjs', 'react'],
  ['react.js', 'react'],
  ['ts', 'typescript'],
  ['js', 'javascript'],
  ['go', 'golang'],
  ['gcp', 'cloud_gcp'],
  ['google cloud', 'cloud_gcp'],
  ['google cloud platform', 'cloud_gcp'],
  ['aws', 'cloud_aws'],
  ['amazon web services', 'cloud_aws'],
  ['machine learning', 'machine_learning'],
  ['ml', 'machine_learning'],
  ['data analytics', 'data_analysis'],
  ['analytics', 'data_analysis'],
  ['problem solving', 'problem_solving'],
  ['critical thinking', 'critical_thinking'],
  ['stakeholder management', 'stakeholder_mgmt'],
  ['product manager', 'product_management'],
  ['project manager', 'project_management'],
  ['team management', 'team_leadership'],
  ['leadership', 'team_leadership'],
  ['e commerce', 'ecommerce'],
  ['e-commerce', 'ecommerce'],
  ['business development', 'business_dev'],
  ['digital marketing', 'marketing'],
  ['analytical thinking', 'analytics_thinking'],
];

/** Shared alias → key map for resume parsing and other normalizers. */
export function buildSkillLookupFromCatalog(catalog: CatalogSkill[]): Map<string, string> {
  const lookup = new Map<string, string>();

  function add(alias: string, skillKey: string): void {
    const normalized = normalizeLookupToken(alias);
    if (normalized) lookup.set(normalized, skillKey);
  }

  for (const skill of catalog) {
    if (!skill?.key) continue; // guard against a malformed cached entry, see normalizeLookupToken's comment
    add(skill.key, skill.key);
    add(skill.key.replace(/_/g, ' '), skill.key);
    add(skill.label, skill.key);
    for (const alias of Array.isArray(skill.aliases) ? skill.aliases : []) {
      add(alias, skill.key);
    }
  }

  for (const [alias, skillKey] of GLOBAL_SKILL_ALIASES) {
    add(alias, skillKey);
  }

  return lookup;
}

export function searchCatalog(
  catalog: CatalogSkill[],
  q: string,
  limit: number,
): SkillSearchResult[] {
  const normalizedQ = normalizeQuery(q);

  if (!normalizedQ) {
    return catalog
      .slice()
      .sort((a, b) => a.label.localeCompare(b.label))
      .slice(0, limit)
      .map(toSearchResult);
  }

  const scored: { skill: CatalogSkill; score: number }[] = [];

  for (const skill of catalog) {
    const label = skill.label.toLowerCase();
    const key = skill.key.toLowerCase().replace(/_/g, ' ');
    let score = 0;

    if (label === normalizedQ || skill.key === normalizedQ) {
      score = 100;
    } else if (label.startsWith(normalizedQ) || key.startsWith(normalizedQ)) {
      score = 80;
    } else if (label.includes(normalizedQ) || key.includes(normalizedQ)) {
      score = 60;
    } else {
      for (const alias of skill.aliases) {
        const aliasNorm = alias.toLowerCase();
        if (aliasNorm.startsWith(normalizedQ)) {
          score = 50;
          break;
        }
        if (aliasNorm.includes(normalizedQ)) {
          score = 40;
          break;
        }
      }
    }

    if (score > 0) scored.push({ skill, score });
  }

  scored.sort(
    (a, b) => b.score - a.score || a.skill.label.localeCompare(b.skill.label),
  );

  return scored.slice(0, limit).map(({ skill }) => toSearchResult(skill));
}

function toSearchResult(skill: CatalogSkill): SkillSearchResult {
  return { key: skill.key, label: skill.label, category: skill.category };
}

export async function loadCatalogFromDb(db: DrizzleDB): Promise<CatalogSkill[]> {
  // verified=true only: unverified (user-submitted) skills are valid profile keys
  // but must never appear in search/recommendations or resolve other users' input.
  const rows = await db
    .select({
      key: skills.key,
      label: skills.label,
      category: skills.category,
      aliases: skills.aliases,
      sort_order: skills.sort_order,
    })
    .from(skills)
    .where(and(eq(skills.is_active, true), eq(skills.verified, true)));

  return rows
    .map((row) => ({
      key: row.key,
      label: row.label,
      category: row.category,
      aliases: Array.isArray(row.aliases) ? row.aliases : [],
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export async function getCatalogVersion(db: DrizzleDB): Promise<number> {
  const [meta] = await db
    .select({ version: skillsCatalogMeta.version })
    .from(skillsCatalogMeta)
    .where(eq(skillsCatalogMeta.id, 1));

  return meta?.version ?? 1;
}

export async function warmRedisCatalog(db: DrizzleDB, redis: Redis): Promise<{
  version: number;
  count: number;
  catalog: CatalogSkill[];
}> {
  const [catalog, version] = await Promise.all([
    loadCatalogFromDb(db),
    getCatalogVersion(db),
  ]);

  await redis.set(META_VERSION_KEY, String(version));
  await redis.set(catalogRedisKey(version), JSON.stringify(catalog));

  l1Cache = { version, catalog };

  return { version, count: catalog.length, catalog };
}

export function clearCatalogL1Cache(): void {
  l1Cache = null;
}

export async function getCatalogFromRedis(redis: Redis): Promise<{
  version: number;
  catalog: CatalogSkill[];
} | null> {
  const versionStr = await redis.get(META_VERSION_KEY);
  if (!versionStr) return null;

  const version = Number.parseInt(versionStr, 10);
  if (!Number.isFinite(version)) return null;

  if (l1Cache?.version === version) {
    return { version, catalog: l1Cache.catalog };
  }

  const raw = await redis.get(catalogRedisKey(version));
  if (!raw) return null;

  try {
    const catalog = JSON.parse(raw) as CatalogSkill[];
    l1Cache = { version, catalog };
    return { version, catalog };
  } catch {
    return null;
  }
}

export async function searchSkillsFromCache(
  redis: Redis,
  q: string,
  limit: number,
): Promise<{ version: number; results: SkillSearchResult[] } | null> {
  const loaded = await getCatalogFromRedis(redis);
  if (!loaded) return null;

  const { version, catalog } = loaded;
  const normalizedQ = normalizeQuery(q);

  if (normalizedQ) {
    const cacheKey = `${SEARCH_CACHE_PREFIX}${version}:${normalizedQ}:${limit}`;
    const cached = await redis.get(cacheKey);
    if (cached) {
      try {
        return { version, results: JSON.parse(cached) as SkillSearchResult[] };
      } catch {
        // fall through to compute
      }
    }

    const results = searchCatalog(catalog, q, limit);
    await redis.setex(cacheKey, SEARCH_CACHE_TTL_SEC, JSON.stringify(results));
    return { version, results };
  }

  return { version, results: searchCatalog(catalog, q, limit) };
}

/**
 * Computes each trajectory skill's real acquiredPct directly from its own
 * tagged activities' completion state — done/total ratio for whichever
 * catalog key the skill resolves to. Prefers the skill's own persisted
 * `trajectory_skills.skill_key` (attached by the AI at generation/refine
 * time — the same canonical key it already tags matching
 * `trajectory_activities.skill_key` with), so the common case is a plain
 * exact-match filter over already-loaded activity rows with no fuzzy
 * matching at all. Falls back to the same label/alias catalog lookup used
 * for resume parsing only for rows written before that column existed, or a
 * name the AI couldn't resolve to any catalog key.
 *
 * Returns a Map keyed by normalizeLookupToken(skill_name). A skill with no
 * resolvable key, or a resolved key with zero tagged activities, has no
 * measured signal yet and is simply absent from the map — callers decide
 * what that means for them (e.g. default to 0%, or keep an existing
 * frozen/cached estimate).
 */
export async function computeSkillActivityPctMap(
  db: DrizzleDB,
  skillRows: { skill_name: string; skill_key: string | null }[],
  activities: { skillKey: string; status: string }[],
  // Callers computing this per-stage across many stages in one request (see
  // trajectory.service.ts) can load the catalog once up front and pass the
  // lookup in, instead of this function re-querying it on every call.
  preloadedLookup?: Map<string, string>,
): Promise<Map<string, number>> {
  const needsFuzzyLookup = skillRows.some((s) => !s.skill_key);
  const lookup = !needsFuzzyLookup
    ? null
    : preloadedLookup ?? buildSkillLookupFromCatalog(await loadCatalogFromDb(db));

  const pctByName = new Map<string, number>();
  for (const s of skillRows) {
    const normName = normalizeLookupToken(s.skill_name);
    const key = s.skill_key ?? lookup?.get(normName) ?? null;
    if (!key) continue;
    const matching = activities.filter((a) => a.skillKey === key);
    if (matching.length === 0) continue;
    const done = matching.filter((a) => a.status === 'done').length;
    pctByName.set(
      normName,
      Math.max(0, Math.min(100, Math.round((done / matching.length) * 100))),
    );
  }
  return pctByName;
}

export async function bumpCatalogVersion(
  db: DrizzleDB,
  source: string,
): Promise<number> {
  const current = await getCatalogVersion(db);
  const next = current + 1;
  const now = new Date();

  await db
    .insert(skillsCatalogMeta)
    .values({ id: 1, version: next, source, last_synced_at: now })
    .onConflictDoUpdate({
      target: skillsCatalogMeta.id,
      set: { version: next, source, last_synced_at: now },
    });

  return next;
}
