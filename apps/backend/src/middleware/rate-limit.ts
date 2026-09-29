import { RateLimiterMemory, RateLimiterRedis } from 'rate-limiter-flexible';
import type { RateLimiterAbstract } from 'rate-limiter-flexible';
import type { Request, Response, NextFunction } from 'express';
import { getRedisClient } from '../lib/redis';

// Redis-backed limiters so limits hold across processes/instances (the in-memory
// limiter multiplied by instance count under autoscaling).
//
// Keyed on the real client IP — NOT plain req.ip. Confirmed via live debug
// logging on dev (2026-08-26) that X-Forwarded-For as it reaches this app
// contains exactly one address, and it's Cloudflare's own edge IP, not the
// visitor's — whatever sits between Cloudflare and this app (Caddy on dev,
// the GCP load balancer on prod) isn't propagating the original client IP
// into X-Forwarded-For. Practical effect: every real visitor through the same
// Cloudflare PoP was sharing one rate-limit bucket, not getting their own.
// Cloudflare always sets `CF-Connecting-IP` to the true visitor IP itself
// (a client can't spoof it — Cloudflare overwrites it on every request that
// reaches them), so that's the authoritative source; req.ip is only a
// fallback for direct/non-Cloudflare traffic (local dev, tests).
// The previous x-user-id / plain x-forwarded-for header keys were client-
// controlled and spoofable — this one isn't.
// A memory insurance limiter keeps requests flowing if Redis is briefly down.
// Tests use pure memory limiters (no Redis dependency).
function resolveClientIp(req: Request): string {
  const cfConnectingIp = req.headers['cf-connecting-ip'];
  if (typeof cfConnectingIp === 'string' && cfConnectingIp.trim()) {
    return cfConnectingIp.trim();
  }
  return req.ip || 'anonymous';
}

// Points tripled 2026-09-24 (see DRIFT-081) — testers hitting 429s during normal
// use; root cause not yet confirmed, this is a stopgap headroom bump, not a fix.
const LIMITS = {
  auth:             { points: 15,  duration: 60 },
  ai:               { points: 30,  duration: 60 },
  booking:          { points: 60,  duration: 60 },
  'general-auth':   { points: 300, duration: 60 },
  'general-unauth': { points: 60,  duration: 60 },
  /** Autocomplete — stricter than general API (per IP). */
  'skills-search':  { points: 120, duration: 60 },
  /** Support ticket creation — request-frequency guard; the per-user open-ticket
   * quota is a separate business-rule check in the service layer, not this. */
  'support-tickets': { points: 15,  duration: 60 },
  /** Referral link clicks — public, no auth, generous (legitimate viral sharing bursts). */
  'referral-click':  { points: 90, duration: 60 },
  /** Gamification reads (XP/badges) — authenticated, generous (polled on dashboard load). */
  gamification:      { points: 180, duration: 60 },
  /** IFSC bank-name autofill while typing the Add Payout Method form. */
  'ifsc-lookup':     { points: 90, duration: 60 },
  /** Invoice PDF downloads — each one is a live Zoho Books API call, and Zoho's
   * API limit is per organization, so keep any one client well under it. */
  'invoice-download': { points: 20, duration: 60 },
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
    const key = resolveClientIp(req);

    // TEMPORARY DEBUG — remove once CF-Connecting-IP is confirmed correct on
    // dev. Root cause already found (see the comment above resolveClientIp);
    // this stays one more round to verify the fix itself before it ships
    // further, same discipline as finding the bug — read real data, don't
    // assume the fix works just because the reasoning sounds right.
    if (process.env['RATE_LIMIT_DEBUG_LOG'] === 'true') {
      console.log('[rate-limit-debug]', {
        category,
        key,
        cfConnectingIp: req.headers['cf-connecting-ip'],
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
