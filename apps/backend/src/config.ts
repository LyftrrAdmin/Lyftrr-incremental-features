import { z } from 'zod';

const BackendConfigSchema = z.object({
  DATABASE_URL:              z.string().url(),
  REDIS_URL:                 z.string().min(1),
  CLERK_SECRET_KEY:          z.string().startsWith('sk_'),
  CLERK_PUBLISHABLE_KEY:     z.string().startsWith('pk_'),
  CLERK_WEBHOOK_SECRET:      z.string().optional(),
  RAZORPAY_KEY_ID:           z.string().optional(),
  RAZORPAY_KEY_SECRET:       z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET:   z.string().optional(),
  FRONTEND_URL:              z.string().default('http://localhost:3000'),
  PORT:                      z.coerce.number().int().positive().default(3001),
  NODE_ENV:                  z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL:                 z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
});

export type BackendConfig = z.infer<typeof BackendConfigSchema>;

export const config = BackendConfigSchema.parse(process.env);
