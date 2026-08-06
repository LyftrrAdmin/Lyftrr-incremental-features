import { and, eq, inArray, ne, notInArray, or } from 'drizzle-orm';
import { PEER_MATCH_CACHE_MAX_ENTRIES, PEER_MATCH_CACHE_TTL_SECONDS } from '@lyftrr/constants';
import { getDb } from '../db';
import { peerConnectRequests, profiles, users, type RoleResolutionMeta } from '../db/schema';
import { getResolvedLevelFromMeta } from './role-resolution.utils';
import { scorePeerMatch } from './peer-match.utils';
import { getRedisClient } from '../lib/redis';
import { schedulePeerMatchCacheBuild } from '../workers/peer-match-cache.queue';

export function peerMatchCacheKey(riserId: string): string {
  return `riser:${riserId}:peer_scores`;
}

const RISER_TYPES = or(eq(users.user_type, 'riser'), eq(users.user_type, 'both'))!;

export interface PeerCard {
  peer_id:          string;
  name:             string;
  avatar_url:       string | null;
  current_role:     string | null;
  current_company:  string | null;
  industry:         string | null;
  years_experience: string | null;
  match_score:      number | null;
}

export interface ListPeersResult {
  peers:      PeerCard[];
  total:      number;
  page:       number;
  limit:      number;
  totalPages: number;
}

type PeerCandidateRow = {
  id:               string;
  name:             string;
  avatar_url:       string | null;
  current_role:     string | null;
  current_company:  string | null;
  industry:         string | null;
  years_experience:  string | null;
  skills:           string[] | null;
  role_resolution_meta: RoleResolutionMeta | null;
};

function toCard(row: PeerCandidateRow, matchScore: number | null): PeerCard {
  return {
    peer_id:          row.id,
    name:             row.name,
    avatar_url:       row.avatar_url,
    current_role:     row.current_role,
    current_company:  row.current_company,
    industry:         row.industry,
    years_experience: row.years_experience,
    match_score:      matchScore,
  };
}

/** Excludes self and anyone the caller already has ANY connect-request history
 * with (pending/accepted/declined, either direction) — discovery only ever
 * surfaces genuinely new candidates, not someone already actioned. */
async function loadCandidates(riserId: string): Promise<PeerCandidateRow[]> {
  const db = getDb();

  const existing = await db
    .select({ requester_id: peerConnectRequests.requester_id, recipient_id: peerConnectRequests.recipient_id })
    .from(peerConnectRequests)
    .where(or(eq(peerConnectRequests.requester_id, riserId), eq(peerConnectRequests.recipient_id, riserId)));

  const excludedIds = new Set<string>([riserId]);
  for (const row of existing) {
    excludedIds.add(row.requester_id);
    excludedIds.add(row.recipient_id);
  }

  const rows = await db
    .select({
      id:               users.id,
      name:             users.name,
      avatar_url:       users.avatar_url,
      current_role:     profiles.current_role,
      current_company:  profiles.current_company,
      industry:         profiles.industry,
      years_experience: profiles.years_experience,
      skills:           profiles.skills,
      role_resolution_meta: profiles.role_resolution_meta,
    })
    .from(users)
    .innerJoin(profiles, eq(profiles.user_id, users.id))
    .where(
      and(
        RISER_TYPES,
        ne(users.id, riserId),
        excludedIds.size > 1 ? notInArray(users.id, [...excludedIds]) : undefined,
      ),
    );

  return rows as PeerCandidateRow[];
}

/**
 * Background build of a Riser's peer-match-score cache (see
 * workers/peer-match-cache.queue.ts) — scores every eligible candidate against
 * the Riser's own profile and writes a ranked ZSET. Meant to run as a
 * background job; listCompatiblePeers() falls back to a live (unranked-cache)
 * query while this runs. Returns the number of peers scored.
 */
export async function buildPeerMatchCache(riserId: string): Promise<number> {
  const db = getDb();
  const redis = getRedisClient();
  const cacheKey = peerMatchCacheKey(riserId);

  const [me] = await db
    .select({ skills: profiles.skills, industry: profiles.industry, meta: profiles.role_resolution_meta })
    .from(profiles)
    .where(eq(profiles.user_id, riserId))
    .limit(1);

  if (!me) {
    await redis.del(cacheKey);
    return 0;
  }

  const mySkills = (me.skills as string[] | null) ?? [];
  const myStage = getResolvedLevelFromMeta(me.meta as RoleResolutionMeta | null, 'current');

  const candidates = await loadCandidates(riserId);
  if (candidates.length === 0) {
    await redis.del(cacheKey);
    return 0;
  }

  const scored = candidates.map((c) => ({
    id: c.id,
    score: scorePeerMatch({
      skillsA:   mySkills,
      skillsB:   (c.skills as string[] | null) ?? [],
      stageA:    myStage,
      stageB:    getResolvedLevelFromMeta(c.role_resolution_meta, 'current'),
      industryA: me.industry,
      industryB: c.industry,
    }),
  }));

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, PEER_MATCH_CACHE_MAX_ENTRIES);

  await redis.del(cacheKey);
  if (top.length > 0) {
    await redis.zadd(cacheKey, ...top.flatMap((s) => [s.score, s.id]));
    await redis.expire(cacheKey, PEER_MATCH_CACHE_TTL_SECONDS);
  }

  return top.length;
}

/**
 * Compatible-peer discovery list, paginated. Warm cache: reads the ranked ZSET
 * and fetches just this page's rows. Cache miss: answers this request with a
 * live scored query (never blocking the Riser on a background job) and
 * enqueues a build so the next request is warm.
 */
export async function listCompatiblePeers(
  riserId: string,
  params: { page: number; limit: number },
): Promise<ListPeersResult> {
  const { page, limit } = params;
  const db = getDb();
  const offset = (page - 1) * limit;
  const cacheKey = peerMatchCacheKey(riserId);
  const redis = getRedisClient();

  const cacheExists = (await redis.exists(cacheKey)) === 1;

  if (cacheExists) {
    const total = await redis.zcard(cacheKey);
    const idsWithScores = await redis.zrevrange(cacheKey, offset, offset + limit - 1, 'WITHSCORES');
    const scoreById = new Map<string, number>();
    const orderedIds: string[] = [];
    for (let i = 0; i < idsWithScores.length; i += 2) {
      orderedIds.push(idsWithScores[i]);
      scoreById.set(idsWithScores[i], Number(idsWithScores[i + 1]));
    }

    const rows = orderedIds.length
      ? await db
          .select({
            id:               users.id,
            name:             users.name,
            avatar_url:       users.avatar_url,
            current_role:     profiles.current_role,
            current_company:  profiles.current_company,
            industry:         profiles.industry,
            years_experience: profiles.years_experience,
            skills:           profiles.skills,
            role_resolution_meta: profiles.role_resolution_meta,
          })
          .from(users)
          .innerJoin(profiles, eq(profiles.user_id, users.id))
          .where(inArray(users.id, orderedIds))
          .then((r) => r as PeerCandidateRow[])
      : [];

    const byId = new Map(rows.map((r) => [r.id, r]));
    const peers = orderedIds
      .map((id) => byId.get(id))
      .filter((r): r is PeerCandidateRow => Boolean(r))
      .map((r) => toCard(r, scoreById.get(r.id) ?? null));

    return { peers, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  // Cache miss — live query for this request, enqueue a build for next time.
  void schedulePeerMatchCacheBuild(riserId).catch((err) => {
    console.error('[peer-match] failed to enqueue peer match cache build', err);
  });

  const [me] = await db
    .select({ skills: profiles.skills, industry: profiles.industry, meta: profiles.role_resolution_meta })
    .from(profiles)
    .where(eq(profiles.user_id, riserId))
    .limit(1);

  const candidates = await loadCandidates(riserId);
  const mySkills = (me?.skills as string[] | null) ?? [];
  const myStage = getResolvedLevelFromMeta((me?.meta as RoleResolutionMeta | null) ?? null, 'current');

  const scored = candidates
    .map((c) => ({
      row: c,
      score: scorePeerMatch({
        skillsA:   mySkills,
        skillsB:   (c.skills as string[] | null) ?? [],
        stageA:    myStage,
        stageB:    getResolvedLevelFromMeta(c.role_resolution_meta, 'current'),
        industryA: me?.industry ?? null,
        industryB: c.industry,
      }),
    }))
    .sort((a, b) => b.score - a.score);

  const total = scored.length;
  const page_ = scored.slice(offset, offset + limit);

  return {
    peers: page_.map(({ row, score }) => toCard(row, score)),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}
