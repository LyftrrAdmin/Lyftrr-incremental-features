/**
 * Config module contracts
 *
 * Each app has its own config.ts that validates process.env at startup via Zod.
 * App crashes with a clear error if required env vars are missing or malformed.
 * No other module may read process.env directly — enforced via ESLint rule (FR-014).
 */

import { z } from 'zod';

// ─── Backend config ──────────────────────────────────────────────────────────────
//  File: apps/backend/src/config.ts

export const BackendConfigSchema = z.object({
  // Database
  DATABASE_URL:          z.string().url(),

  // Redis (shared instance for BullMQ + rate limiting)
  REDIS_URL:             z.string().min(1),

  // Clerk auth
  CLERK_SECRET_KEY:      z.string().startsWith('sk_'),
  CLERK_PUBLISHABLE_KEY: z.string().startsWith('pk_'),
  CLERK_WEBHOOK_SECRET:  z.string().optional(),

  // Server
  PORT:                  z.coerce.number().int().positive().default(3001),
  NODE_ENV:              z.enum(['development', 'test', 'production']).default('development'),

  // Logging
  LOG_LEVEL:             z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
});

export type BackendConfig = z.infer<typeof BackendConfigSchema>;

// Usage in apps/backend/src/config.ts:
// export const config = BackendConfigSchema.parse(process.env);

// ─── Frontend config ─────────────────────────────────────────────────────────────
//  File: apps/frontend/src/config.ts
//  Note: Next.js only exposes NEXT_PUBLIC_* vars to the browser bundle.

export const FrontendConfigSchema = z.object({
  // Clerk (public key only — secret key never exposed to frontend)
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().startsWith('pk_'),
  NEXT_PUBLIC_CLERK_SIGN_IN_URL:     z.string().default('/sign-in'),
  NEXT_PUBLIC_CLERK_SIGN_UP_URL:     z.string().default('/sign-up'),
  NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL: z.string().default('/dashboard'),

  // API
  NEXT_PUBLIC_API_URL: z.string().url().default('http://localhost:3001'),

  // Environment
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export type FrontendConfig = z.infer<typeof FrontendConfigSchema>;

// Usage in apps/frontend/src/config.ts:
// export const config = FrontendConfigSchema.parse(process.env);

// ─── ESLint rule contract ─────────────────────────────────────────────────────────
//  The following ESLint rule pattern blocks process.env access outside config.ts.
//  Add to eslint.config.ts under a rule targeting all files EXCEPT **/config.ts:
//
//  'no-restricted-syntax': [
//    'error',
//    {
//      selector: "MemberExpression[object.name='process'][property.name='env']",
//      message: "Access process.env only via config.ts — import { config } instead."
//    }
//  ]
