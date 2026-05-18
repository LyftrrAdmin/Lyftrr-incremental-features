import { eq } from 'drizzle-orm';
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
  return q.trim().toLowerCase();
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
  const rows = await db
    .select({
      key: skills.key,
      label: skills.label,
      category: skills.category,
      aliases: skills.aliases,
      sort_order: skills.sort_order,
    })
    .from(skills)
    .where(eq(skills.is_active, true));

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
}> {
  const [catalog, version] = await Promise.all([
    loadCatalogFromDb(db),
    getCatalogVersion(db),
  ]);

  await redis.set(META_VERSION_KEY, String(version));
  await redis.set(catalogRedisKey(version), JSON.stringify(catalog));

  l1Cache = { version, catalog };

  return { version, count: catalog.length };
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
