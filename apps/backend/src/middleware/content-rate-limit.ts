import type { Response } from 'express';
import { RateLimiterMemory, RateLimiterRedis, type RateLimiterAbstract } from 'rate-limiter-flexible';
import { getRedisClient } from '../lib/redis';

/**
 * The "content" rate-limit bucket for the Feed. Keyed on the authenticated USER ID, never the IP
 * (per-IP limits punish people sharing an office network). Each action has its own allowance.
 */
export const CONTENT_LIMITS = {
  post: { points: 10, duration: 3600 },
  comment: { points: 30, duration: 60 },
  like: { points: 120, duration: 60 },
  report: { points: 10, duration: 3600 },
  impression: { points: 60, duration: 60 },
  upload: { points: 20, duration: 3600 },
  webinar_create: { points: 10, duration: 3600 },
  /** Each one creates a real Teams meeting + calendar invite in the organiser mailbox. */
  webinar_teams_link: { points: 10, duration: 3600 },
  /** Keyed on user id, or the visitor IP for off-platform (guest) registrations. */
  webinar_register: { points: 20, duration: 3600 },
} as const;

export type ContentAction = keyof typeof CONTENT_LIMITS;

const cache = new Map<ContentAction, RateLimiterAbstract>();

function limiterFor(action: ContentAction): RateLimiterAbstract {
  let l = cache.get(action);
  if (l) return l;
  const { points, duration } = CONTENT_LIMITS[action];
  const memory = process.env['NODE_ENV'] === 'test' || process.env['RATE_LIMIT_STORE'] === 'memory';
  l = memory
    ? new RateLimiterMemory({ points, duration })
    : new RateLimiterRedis({
        storeClient: getRedisClient(),
        keyPrefix: `rl:content:${action}`,
        points,
        duration,
        insuranceLimiter: new RateLimiterMemory({ points, duration }),
      });
  cache.set(action, l);
  return l;
}

/** Test hook: forget limiter state. */
export function resetContentLimiters(): void {
  cache.clear();
}

/** Consumes one point for `userId`. Writes the 429 (same shape as the global limiter) and returns false when exceeded. */
export async function enforceContentLimit(res: Response, action: ContentAction, userId: string): Promise<boolean> {
  try {
    await limiterFor(action).consume(userId);
    return true;
  } catch (rej) {
    const ms = (rej as { msBeforeNext?: number }).msBeforeNext ?? 60000;
    const retry = Math.ceil(ms / 1000);
    res.set('Retry-After', String(retry));
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMIT_EXCEEDED', message: `Too many requests. Retry after ${retry} seconds.` },
    });
    return false;
  }
}
