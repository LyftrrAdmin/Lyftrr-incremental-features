import { and, eq } from 'drizzle-orm';
import pino from 'pino';
import { config } from '../config';
import { getDb } from '../db';
import { getRedisClient } from '../lib/redis';
import { trajectoryPathOptions } from '../db/schema';
import { trajectorySummarySchema, type TrajectorySummary } from '../contracts/trajectory';
import { loadProfileSnapshot, parsePathOptionId } from './trajectory.service';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'trajectory-summary.service' },
});

/**
 * Every view of the detail page re-triggers the AI call above (including its
 * LLM-backed aiImpact step), so a raised timeout alone still means a slow
 * page on every repeat visit. Cache the successful result — never the
 * ai_unavailable/no_catalog_match cases, so a transient AI miss doesn't get
 * stuck. Keyed per-user (aiImpact reflects the user's own skills/movement_type,
 * not just the catalog doc) with a 1h TTL — short enough that a profile change
 * (e.g. Refine) isn't stuck stale for long, unlike roi-cache's 24h since there's
 * no equivalent invalidation hook here.
 */
const SUMMARY_CACHE_TTL_SECONDS = 60 * 60;

function summaryCacheKey(userId: string, catalogTrajectoryId: string): string {
  return `trajectory:summary:cache:${userId}:${catalogTrajectoryId}`;
}

async function readSummaryCache(
  userId: string,
  catalogTrajectoryId: string,
): Promise<TrajectorySummary | null> {
  const raw = await getRedisClient().get(summaryCacheKey(userId, catalogTrajectoryId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as TrajectorySummary;
  } catch {
    return null;
  }
}

async function writeSummaryCache(
  userId: string,
  catalogTrajectoryId: string,
  summary: TrajectorySummary,
): Promise<void> {
  await getRedisClient().set(
    summaryCacheKey(userId, catalogTrajectoryId),
    JSON.stringify(summary),
    'EX',
    SUMMARY_CACHE_TTL_SECONDS,
  );
}

export class PathNotFoundError extends Error {
  constructor() {
    super('path_not_found');
    this.name = 'PathNotFoundError';
  }
}

export interface TrajectorySummaryResult {
  summary: TrajectorySummary | null;
  /** Why `summary` is null — absent when it's populated. Never fabricate
   * content for either case; the frontend renders an honest "not available"
   * state instead. */
  reason?: 'no_catalog_match' | 'ai_unavailable';
}

/** Calls the AI service's trajectory summary endpoint. Despite the "no-LLM"
 * framing, `thingsToKnow.aiImpact` is enriched by one LLM call on the AI side
 * (see apps/AI's trajectory_summary.py) with the same latency variance as
 * path/milestone generation — a fixed 15s abort here consistently lost that
 * race in practice (observed 8.7s-56.7s real completions, all aborted).
 * Reuses TRAJECTORY_JOB_DEADLINE_MS rather than a second magic timeout, since
 * that's already this codebase's single "how long do we wait on AI" budget.
 * Same graceful-degrade shape as `callAiResolveProfileRoles` — unconfigured,
 * non-2xx, timeout, or a malformed response all return `null` rather than
 * throwing, since this is a supplementary detail panel, not the main
 * trajectory-generation path. */
async function callAiTrajectorySummary(
  catalogTrajectoryId: string,
  profile: Awaited<ReturnType<typeof loadProfileSnapshot>>,
): Promise<TrajectorySummary | null> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) {
    log.warn({ event: 'trajectory.summary.ai_unconfigured' });
    return null;
  }

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), config.TRAJECTORY_JOB_DEADLINE_MS);
  try {
    const res = await fetch(`${base}/internal/trajectory/summary`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Api-Key': key,
      },
      body: JSON.stringify({
        catalogTrajectoryId,
        profile,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({ event: 'trajectory.summary.ai_http_error', status: res.status });
      return null;
    }
    const json = await res.json();
    const parsed = trajectorySummarySchema.safeParse(json);
    if (!parsed.success) {
      log.warn({ event: 'trajectory.summary.ai_malformed_response' });
      return null;
    }
    return parsed.data;
  } catch (err) {
    log.warn({ event: 'trajectory.summary.ai_fetch_error', err: String(err) });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/** Owner-scoped lookup, same pattern as `selectPath` — a path belongs to
 * exactly one Riser and can't be summarized by anyone else. */
export async function getTrajectorySummaryForPath(
  userId: string,
  pathExternalId: string,
): Promise<TrajectorySummaryResult> {
  const pathId = parsePathOptionId(pathExternalId);
  if (!pathId) throw new PathNotFoundError();

  const db = getDb();
  const [opt] = await db
    .select({ catalogTrajectoryId: trajectoryPathOptions.catalog_trajectory_id })
    .from(trajectoryPathOptions)
    .where(and(eq(trajectoryPathOptions.id, pathId), eq(trajectoryPathOptions.user_id, userId)))
    .limit(1);
  if (!opt) throw new PathNotFoundError();

  const catalogTrajectoryId = opt.catalogTrajectoryId?.trim();
  if (!catalogTrajectoryId) {
    // Generated/stub path — no catalog document exists to summarize. Real
    // absence, not an error; the frontend shows an honest empty state.
    return { summary: null, reason: 'no_catalog_match' };
  }

  const cached = await readSummaryCache(userId, catalogTrajectoryId);
  if (cached) return { summary: cached };

  const profile = await loadProfileSnapshot(userId);
  const summary = await callAiTrajectorySummary(catalogTrajectoryId, profile);
  if (!summary) return { summary: null, reason: 'ai_unavailable' };

  await writeSummaryCache(userId, catalogTrajectoryId, summary);
  return { summary };
}
