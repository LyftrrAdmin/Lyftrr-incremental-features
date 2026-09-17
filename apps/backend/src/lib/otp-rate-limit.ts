/**
 * Per-phone-number rate limiting for OTP send — deliberately separate from
 * middleware/rate-limit.ts's per-IP `auth` category. SMS OTP send endpoints
 * are a known fraud target ("SMS pumping": hitting send-otp for arbitrary
 * numbers to run up the SMS bill with no intent to verify) — an attacker
 * rotates IPs trivially, but a phone number is the actual scarce/costly
 * resource, so it needs its own key. Same RateLimiterRedis/Memory + insurance
 * pattern as rate-limit.ts, just keyed differently.
 *
 * Two layers, both must pass:
 *  - cooldown: 1 send per 30s per phone — matches the existing OtpPanel/
 *    VerifyPhonePanel UI's own RESEND_SECONDS=30 countdown, so the backend
 *    enforces exactly what the UI already promises, not a mismatched number.
 *  - daily cap: 25 sends per phone per 24h — the actual abuse guard.
 */
import { RateLimiterMemory, RateLimiterRedis } from 'rate-limiter-flexible';
import type { RateLimiterAbstract } from 'rate-limiter-flexible';
import { getRedisClient } from './redis';

function useMemory(): boolean {
  return process.env['NODE_ENV'] === 'test' || process.env['RATE_LIMIT_STORE'] === 'memory';
}

let cooldownLimiter: RateLimiterAbstract | null = null;
let dailyLimiter: RateLimiterAbstract | null = null;

function getCooldownLimiter(): RateLimiterAbstract {
  if (cooldownLimiter) return cooldownLimiter;
  const opts = { points: 1, duration: 30 };
  cooldownLimiter = useMemory()
    ? new RateLimiterMemory(opts)
    : new RateLimiterRedis({
        storeClient: getRedisClient(),
        keyPrefix: 'rl:otp-send-cooldown',
        ...opts,
        insuranceLimiter: new RateLimiterMemory(opts),
      });
  return cooldownLimiter;
}

function getDailyLimiter(): RateLimiterAbstract {
  if (dailyLimiter) return dailyLimiter;
  const opts = { points: 25, duration: 24 * 60 * 60 };
  dailyLimiter = useMemory()
    ? new RateLimiterMemory(opts)
    : new RateLimiterRedis({
        storeClient: getRedisClient(),
        keyPrefix: 'rl:otp-send-daily',
        ...opts,
        insuranceLimiter: new RateLimiterMemory(opts),
      });
  return dailyLimiter;
}

export class OtpRateLimitError extends Error {
  constructor(public readonly retryAfterSeconds: number, public readonly reason: 'cooldown' | 'daily_cap') {
    super(`OTP send rate limited (${reason}), retry after ${retryAfterSeconds}s`);
    this.name = 'OtpRateLimitError';
  }
}

/** Throws OtpRateLimitError if `phone` (E.164) is currently rate limited. Call before every MSG91 sendOtp(). */
export async function consumeOtpSendLimit(phone: string): Promise<void> {
  try {
    await getCooldownLimiter().consume(phone);
  } catch (rejRes) {
    const msBeforeNext = (rejRes as { msBeforeNext?: number }).msBeforeNext ?? 30000;
    throw new OtpRateLimitError(Math.ceil(msBeforeNext / 1000), 'cooldown');
  }
  try {
    await getDailyLimiter().consume(phone);
  } catch (rejRes) {
    const msBeforeNext = (rejRes as { msBeforeNext?: number }).msBeforeNext ?? 86400000;
    throw new OtpRateLimitError(Math.ceil(msBeforeNext / 1000), 'daily_cap');
  }
}
