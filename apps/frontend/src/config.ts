import { z } from 'zod';

const FrontendConfigSchema = z.object({
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:  z.string().startsWith('pk_'),
  NEXT_PUBLIC_CLERK_SIGN_IN_URL:      z.string().default('/sign-in'),
  NEXT_PUBLIC_CLERK_SIGN_UP_URL:      z.string().default('/sign-up'),
  // Intentionally a literal, not REDIRECT_PATHS.RISER_HOME from @lyftrr/constants —
  // this file is also imported by next.config.ts, which Next.js transpiles through
  // a separate, restricted pipeline that doesn't resolve monorepo path aliases.
  // Must still match REDIRECT_PATHS.RISER_HOME by hand; every deployed environment
  // sets its own env value below anyway — .env drifting to a retired page (not this
  // default) is what actually caused the dev-app routing bug.
  NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL: z.string().default('/dashboard'),
  NEXT_PUBLIC_API_URL:                z.string().url().default('http://localhost:3001'),
  // Our own public origin — the base every redirect in proxy.ts and elsewhere must use
  // instead of request.url. Behind this project's reverse proxy (without trusted
  // forwarded headers), request.url's origin can resolve to the frontend container's
  // own internal Docker hostname/port rather than the real public site (DRIFT-045) —
  // this constant is what fixes that class of bug for good, the same way FRONTEND_URL
  // already does on the backend.
  NEXT_PUBLIC_APP_URL:                z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_RAZORPAY_KEY_ID:        z.string().optional(),
  // Single switch for the phone-based login/verification feature (tab,
  // registration-time verification). Default true as of the MSG91 OTP
  // integration — phone sign-in/verification now runs on MSG91 send/verify +
  // a Clerk sign-in-ticket exchange, not Clerk's own SMS (see
  // _command-center/docs/msg91-clerk-mobile-otp-auth-spec.md). Phone-based
  // 2FA (TwoFactorPanel) is unaffected by this flag's meaning changing — it
  // still runs on Clerk's own second-factor SMS regardless.
  NEXT_PUBLIC_ENABLE_PHONE_LOGIN:      z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  NEXT_PUBLIC_FEED_MOCK:              z.enum(['true', 'false']).default('false').transform((v) => v === 'true').optional(),
  // Comma list of feed sections that stay FAKE while the rest use the real API (see lib/feed-api.ts).
  NEXT_PUBLIC_FEED_MOCK_SECTIONS:     z.string().optional(),
  NODE_ENV:                           z.enum(['development', 'test', 'production']).default('development'),
  // Server-side only — never exposed to the client bundle (no NEXT_PUBLIC_ prefix).
  // Optional so client-side imports of config.ts don't fail validation.
  CLERK_SECRET_KEY:                   z.string().optional(),
});

export type FrontendConfig = z.infer<typeof FrontendConfigSchema>;

export const config = FrontendConfigSchema.parse({
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:   process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  NEXT_PUBLIC_CLERK_SIGN_IN_URL:       process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL,
  NEXT_PUBLIC_CLERK_SIGN_UP_URL:       process.env.NEXT_PUBLIC_CLERK_SIGN_UP_URL,
  NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL: process.env.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL,
  NEXT_PUBLIC_API_URL:                 process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_APP_URL:                 process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_RAZORPAY_KEY_ID:         process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
  NEXT_PUBLIC_ENABLE_PHONE_LOGIN:      process.env.NEXT_PUBLIC_ENABLE_PHONE_LOGIN,
  NEXT_PUBLIC_FEED_MOCK:               process.env.NEXT_PUBLIC_FEED_MOCK,
  NEXT_PUBLIC_FEED_MOCK_SECTIONS:      process.env.NEXT_PUBLIC_FEED_MOCK_SECTIONS,
  NODE_ENV:                            process.env.NODE_ENV,
  CLERK_SECRET_KEY:                    process.env.CLERK_SECRET_KEY,
});
