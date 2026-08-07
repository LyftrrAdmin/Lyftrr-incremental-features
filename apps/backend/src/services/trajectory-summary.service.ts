import { and, eq } from 'drizzle-orm';
import pino from 'pino';
import { config } from '../config';
import { getDb } from '../db';
import { trajectoryPathOptions } from '../db/schema';
import { trajectorySummarySchema, type TrajectorySummary } from '../contracts/trajectory';
import { loadProfileSnapshot, parsePathOptionId } from './trajectory.service';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'trajectory-summary.service' },
});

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

/** Calls the AI service's deterministic (no-LLM) trajectory summary endpoint.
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
  const timeout = setTimeout(() => ctrl.abort(), 15_000);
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

  const profile = await loadProfileSnapshot(userId);
  const summary = await callAiTrajectorySummary(catalogTrajectoryId, profile);
  return summary ? { summary } : { summary: null, reason: 'ai_unavailable' };
}
