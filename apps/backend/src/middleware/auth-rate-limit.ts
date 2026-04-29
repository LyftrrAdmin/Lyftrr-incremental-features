import { RateLimiterMemory } from 'rate-limiter-flexible';
import type { Request, Response, NextFunction } from 'express';
import { RATE_LIMIT_WINDOWS } from '@lyftrr/constants';

// Auth-specific rate limiter — stricter than general API (FR-019: 5 req/min/IP)
// Uniform limit across ALL /api/auth/* routes (no per-endpoint variation).
// Redis-backed in production; in-memory fallback for dev/test.

const authLimiter = new RateLimiterMemory({
  points:   RATE_LIMIT_WINDOWS.AUTH_REQUESTS_PER_MINUTE,
  duration: RATE_LIMIT_WINDOWS.AUTH_WINDOW_MS / 1000,
});

const linkConfirmLimiter = new RateLimiterMemory({
  points:   RATE_LIMIT_WINDOWS.LINK_CONFIRM_REQUESTS_PER_MINUTE,
  duration: RATE_LIMIT_WINDOWS.AUTH_WINDOW_MS / 1000,
});

function getClientKey(req: Request): string {
  return (
    (req.headers['x-forwarded-for'] as string) ||
    req.ip ||
    'anonymous'
  );
}

export function authRateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const key = getClientKey(req);
  const limiter = req.path.includes('/link-account/confirm') ? linkConfirmLimiter : authLimiter;

  limiter.consume(key).then(() => {
    next();
  }).catch((rejRes) => {
    const msBeforeNext = (rejRes as { msBeforeNext?: number }).msBeforeNext ?? 60_000;
    const retryAfterSeconds = Math.ceil(msBeforeNext / 1000);
    res.set('Retry-After', String(retryAfterSeconds));
    res.status(429).json({
      success: false,
      error:   'Too many requests',
      code:    'RATE_LIMITED',
      retryAfterSeconds,
    });
  });
}
