import { z } from 'zod';

const FrontendConfigSchema = z.object({
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:  z.string().startsWith('pk_'),
  NEXT_PUBLIC_CLERK_SIGN_IN_URL:      z.string().default('/sign-in'),
  NEXT_PUBLIC_CLERK_SIGN_UP_URL:      z.string().default('/sign-up'),
  NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL: z.string().default('/dashboard'),
  NEXT_PUBLIC_API_URL:                z.string().url().default('http://localhost:3001'),
  NODE_ENV:                           z.enum(['development', 'test', 'production']).default('development'),
});

export type FrontendConfig = z.infer<typeof FrontendConfigSchema>;

export const config = FrontendConfigSchema.parse({
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:   process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  NEXT_PUBLIC_CLERK_SIGN_IN_URL:       process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL,
  NEXT_PUBLIC_CLERK_SIGN_UP_URL:       process.env.NEXT_PUBLIC_CLERK_SIGN_UP_URL,
  NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL: process.env.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL,
  NEXT_PUBLIC_API_URL:                 process.env.NEXT_PUBLIC_API_URL,
  NODE_ENV:                            process.env.NODE_ENV,
});
