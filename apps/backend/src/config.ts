import path from 'path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

// apps/backend/.env (works from src/ in dev and dist/ in production)
loadDotenv({ path: path.resolve(__dirname, '..', '.env') });

const BackendConfigSchema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().min(1),
  CLERK_SECRET_KEY: z.string().startsWith('sk_'),
  CLERK_PUBLISHABLE_KEY: z.string().startsWith('pk_'),
  CLERK_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  HMS_ACCESS_KEY: z.string().optional(),
  HMS_SECRET: z.string().optional(),
  HMS_TEMPLATE_ID: z.string().optional(),
  HMS_WEBHOOK_SECRET: z.string().optional(),
  HMS_WEBHOOK_HEADER_NAME: z.string().default('x-hms-webhook-secret'),
  // RazorPayX — same key pair as Razorpay; account number is the source balance for payouts
  RAZORPAYX_ACCOUNT_NUMBER: z.string().optional(),
  RAZORPAYX_WEBHOOK_SECRET: z.string().optional(),
  FRONTEND_URL: z.string().default('http://localhost:3000'),
  PORT: z.coerce.number().int().positive().default(3001),
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])
    .default('info'),
  /** Lyftrr AI FastAPI base URL (no trailing slash). Omit to use worker stubs. */
  AI_SERVICE_URL: z.string().optional(),
  /** Shared secret for ``X-Internal-Api-Key`` on AI ``/internal/*`` routes. */
  AI_INTERNAL_API_KEY: z.string().optional(),
  /** Idle ping interval for trajectory SSE endpoints (milliseconds). */
  TRAJECTORY_SSE_PING_MS: z.coerce.number().int().positive().default(15_000),
  /** Hard deadline for a single trajectory job (AI fetch + persist), milliseconds. */
  TRAJECTORY_JOB_DEADLINE_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(60_000),
  /** Hours a Lifter has to accept/decline/suggest-alternative on a session request
   * before it auto-expires (session-response-expiry sweep). */
  SESSION_RESPONSE_WINDOW_HOURS: z.coerce.number().int().positive().default(24),
  /** Public GCS bucket for user uploads (e.g. profile pictures). Omit to disable uploads. */
  GCS_BUCKET: z.string().optional(),
  /** Private GCS bucket (no allUsers IAM binding) for user-submitted attachments served via
   * short-lived signed URLs, e.g. support ticket attachments. Omit to disable attachment upload. */
  GCS_PRIVATE_BUCKET: z.string().optional(),
  // LinkedIn OAuth (authorization-code flow, separate from Clerk's own OIDC connection) —
  // used to fetch and save a Lifter's real profile URL during onboarding. Requires the
  // `r_profile_basicinfo` scope on the LinkedIn app; LINKEDIN_REDIRECT_URI must exactly match
  // an Authorized Redirect URL registered in the LinkedIn Developer Console for that app.
  LINKEDIN_CLIENT_ID: z.string().optional(),
  LINKEDIN_CLIENT_SECRET: z.string().optional(),
  LINKEDIN_REDIRECT_URI: z.string().optional(),
});

export type BackendConfig = z.infer<typeof BackendConfigSchema>;

const parsed = BackendConfigSchema.safeParse(process.env);
if (!parsed.success) {
  console.error(
    '[lyftrr-api] Invalid environment (check apps/backend/.env on the host):',
  );
  console.error(parsed.error.format());
  process.exit(1);
}
export const config = parsed.data;
