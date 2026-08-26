import { RateLimiterMemory, RateLimiterRedis } from 'rate-limiter-flexible';
import type { RateLimiterAbstract } from 'rate-limiter-flexible';
import type { Request, Response, NextFunction } from 'express';
import { getRedisClient } from '../lib/redis';

// Redis-backed limiters so limits hold across processes/instances (the in-memory
// limiter multiplied by instance count under autoscaling). Keyed on req.ip, which
// is the real client IP because index.ts sets `trust proxy` — the previous
// x-user-id / x-forwarded-for header keys were client-controlled and spoofable.
// A memory insurance limiter keeps requests flowing if Redis is briefly down.
// Tests use pure memory limiters (no Redis dependency).

const LIMITS = {
  auth:             { points: 5,   duration: 60 },
  ai:               { points: 10,  duration: 60 },
  booking:          { points: 20,  duration: 60 },
  'general-auth':   { points: 100, duration: 60 },
  'general-unauth': { points: 20,  duration: 60 },
  /** Autocomplete — stricter than general API (per IP). */
  'skills-search':  { points: 40,  duration: 60 },
  /** Support ticket creation — request-frequency guard; the per-user open-ticket
   * quota is a separate business-rule check in the service layer, not this. */
  'support-tickets': { points: 5,  duration: 60 },
  /** Referral link clicks — public, no auth, generous (legitimate viral sharing bursts). */
  'referral-click':  { points: 30, duration: 60 },
  /** Gamification reads (XP/badges) — authenticated, generous (polled on dashboard load). */
  gamification:      { points: 60, duration: 60 },
  /** IFSC bank-name autofill while typing the Add Payout Method form. */
  'ifsc-lookup':     { points: 30, duration: 60 },
} as const;

export type RateLimitCategory = keyof typeof LIMITS;

// Temporary, explicitly-scoped bypass for coordinated load testing — set
// RATE_LIMIT_ALLOWLIST (comma-separated IPs) only for the test window, then
// unset it. Unset/empty (the default) yields an empty set, so every category
// is enforced for every IP exactly as before — this is dead weight until
// someone deliberately sets the env var.
const ALLOWLISTED_IPS = new Set(
  (process.env['RATE_LIMIT_ALLOWLIST'] ?? '')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean),
);

const limiterCache = new Map<RateLimitCategory, RateLimiterAbstract>();

function getLimiter(category: RateLimitCategory): RateLimiterAbstract {
  let limiter = limiterCache.get(category);
  if (limiter) return limiter;

  const { points, duration } = LIMITS[category];
  const useMemory =
    process.env['NODE_ENV'] === 'test' ||
    process.env['RATE_LIMIT_STORE'] === 'memory';

  limiter = useMemory
    ? new RateLimiterMemory({ points, duration })
    : new RateLimiterRedis({
        storeClient: getRedisClient(),
        keyPrefix: `rl:${category}`,
        points,
        duration,
        insuranceLimiter: new RateLimiterMemory({ points, duration }),
      });

  limiterCache.set(category, limiter);
  return limiter;
}

export function createRateLimitMiddleware(category: RateLimitCategory) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const key = req.ip || 'anonymous';

    // TEMPORARY DEBUG — remove once the allowlist-bypass mismatch is root-caused.
    // Logs exactly what trust-proxy resolves req.ip to, plus the raw header and
    // the full req.ips hop chain, so we stop guessing (IPv4 vs IPv6 vs an
    // intermediate proxy hop vs the 'anonymous' fallback) and just read it.
    if (process.env['RATE_LIMIT_DEBUG_LOG'] === 'true') {
      console.log('[rate-limit-debug]', {
        category,
        key,
        reqIp: req.ip,
        reqIps: req.ips,
        xForwardedFor: req.headers['x-forwarded-for'],
        allowlisted: ALLOWLISTED_IPS.has(key),
        allowlistSize: ALLOWLISTED_IPS.size,
      });
    }

    if (ALLOWLISTED_IPS.has(key)) {
      next();
      return;
    }

    try {
      await getLimiter(category).consume(key);
      next();
    } catch (rejRes) {
      const msBeforeNext = (rejRes as { msBeforeNext?: number }).msBeforeNext ?? 60000;
      const retryAfterSeconds = Math.ceil(msBeforeNext / 1000);
      res.set('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: `Too many requests. Retry after ${retryAfterSeconds} seconds.`,
        },
      });
    }
  };
}
