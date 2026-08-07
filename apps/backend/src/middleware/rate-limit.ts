import { RateLimiterMemory } from 'rate-limiter-flexible';
import type { Request, Response, NextFunction } from 'express';

// In-memory limiters for Sprint 1 (Redis-backed in production via RateLimiterRedis)
// Redis upgrade path: replace RateLimiterMemory with RateLimiterRedis using the same API

const limiters = {
  auth:           new RateLimiterMemory({ points: 5,   duration: 60 }),
  ai:             new RateLimiterMemory({ points: 10,  duration: 60 }),
  booking:        new RateLimiterMemory({ points: 20,  duration: 60 }),
  'general-auth': new RateLimiterMemory({ points: 100, duration: 60 }),
  'general-unauth': new RateLimiterMemory({ points: 20, duration: 60 }),
  /** Autocomplete — stricter than general API (per IP / user). */
  'skills-search': new RateLimiterMemory({ points: 40, duration: 60 }),
  /** Support ticket creation — request-frequency guard; the per-user open-ticket
   * quota is a separate business-rule check in the service layer, not this. */
  'support-tickets': new RateLimiterMemory({ points: 5, duration: 60 }),
  /** Referral link clicks — public, no auth, generous (legitimate viral sharing bursts). */
  'referral-click': new RateLimiterMemory({ points: 30, duration: 60 }),
  /** Gamification reads (XP/badges) — authenticated, generous (polled on dashboard load). */
  gamification: new RateLimiterMemory({ points: 60, duration: 60 }),
  /** IFSC bank-name autofill while typing the Add Payout Method form. */
  'ifsc-lookup': new RateLimiterMemory({ points: 30, duration: 60 }),
} as const;

export type RateLimitCategory = keyof typeof limiters;

export function createRateLimitMiddleware(category: RateLimitCategory) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const key =
      (req.headers['x-user-id'] as string) ||
      (req.headers['x-forwarded-for'] as string) ||
      req.ip ||
      'anonymous';

    try {
      await limiters[category].consume(key);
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
