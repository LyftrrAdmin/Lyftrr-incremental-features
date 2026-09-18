import path from 'path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import { TRAJECTORY_JOB_DEADLINE_MS as TRAJECTORY_JOB_DEADLINE_MS_DEFAULT } from '@lyftrr/constants';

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
  // RevenueCat — mobile IAP (Google Play Billing / Apple IAP) billing rail,
  // alongside Razorpay for web. See
  // _command-center/docs/mobile-subscription-billing-backend-plan.md.
  // Static bearer secret RC sends on every webhook call (dashboard-configured,
  // not HMAC-derived like Razorpay's).
  REVENUECAT_WEBHOOK_SECRET: z.string().optional(),
  // Secret API key (starts with "sk_") for server-side REST calls to
  // independently verify a subscriber's entitlement — never the public key,
  // which is client-SDK-only and cannot read subscriber state.
  REVENUECAT_SECRET_API_KEY: z.string().optional(),
  // Fail-closed by default: a sandbox/TestFlight purchase must never grant
  // real production entitlement. Only dev/staging .env files should set this
  // true, so local/dev testing against RC's sandbox mode actually works.
  // Deliberately NOT z.coerce.boolean() — see LOCAL_AUTO_PROVISION_USERS's
  // comment below: that coerces the string "false" to `true`, the wrong way
  // round for a switch that must stay off (fail closed) unless explicitly on.
  REVENUECAT_ALLOW_SANDBOX: z.string().optional().transform((v) => v === 'true'),
  // MSG91 — SMS OTP send/verify for phone sign-in and registration-time phone
  // verification (see _command-center/docs/msg91-clerk-mobile-otp-auth-spec.md).
  // Server-side only, never exposed to the client.
  MSG91_AUTH_KEY: z.string().optional(),
  // OTP template registered in MSG91's dashboard under the approved "LYFTRR" DLT header.
  MSG91_OTP_TEMPLATE_ID: z.string().optional(),
  // DEV-ONLY, explicitly one-time-approved exception to this repo's own
  // "no auth bypasses" rule — unblocks mobile integration testing while real
  // DLT/MSG91 template approval is pending. MUST remain unset in production;
  // see lib/msg91.ts's header comment for exactly what it does and why.
  // Never set this in the production GCP Cloud Run config.
  MSG91_DEV_STATIC_OTP: z.string().optional(),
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
  /**
   * Hard deadline for a single trajectory job (AI fetch + persist), milliseconds.
   * Default sourced from @lyftrr/constants so the frontend's own polling/timeout
   * ceiling (apps/frontend/src/lib/trajectory-paths.ts) can derive from the same
   * number instead of an independently hardcoded one (DRIFT-061). Still
   * env-overridable per environment.
   */
  TRAJECTORY_JOB_DEADLINE_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(TRAJECTORY_JOB_DEADLINE_MS_DEFAULT),
  /**
   * How many trajectory jobs (generate_paths/generate_milestones/refine, all
   * one shared queue) the worker processes at once. Left at 2 by default —
   * raising it isn't free: every concurrent job also calls apps/AI, and this
   * repo has no visibility into that service's real Vertex AI/Gemini quota.
   * Bump this only after confirming there's actual headroom upstream.
   */
  TRAJECTORY_WORKER_CONCURRENCY: z.coerce.number().int().positive().default(2),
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
  // Comma-separated allowlist of native app redirect_uri values /api/auth/linkedin-connect/start
  // may hand back to /callback (custom URL schemes only — web origins go through
  // ALLOWED_ORIGINS/Origin-header resolution instead). A request with a redirect_uri not on
  // this list is rejected outright rather than silently falling back to the web redirect,
  // so a misconfigured mobile build fails loudly instead of quietly landing on the website.
  MOBILE_APP_REDIRECT_ALLOWLIST: z.string().default('lyftrr://sso-callback'),
  /** Whether a brand-new or edited service offering needs admin review before
   * Risers can see it. Default true (real review, starts 'pending') — set
   * REQUIRE_OFFERING_APPROVAL=false to auto-approve instead, kept
   * flag-controlled so that can change without a code change. */
  REQUIRE_OFFERING_APPROVAL: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  // Cloud-Run readiness gates. Defaults preserve single-process VPS behaviour;
  // production sets these false on the API service (workers/migrations/cron run
  // as separate Cloud Run services/jobs — see docs/production-architecture-gcp.md).
  /**
   * Baseline questionnaire asks about the TARGET role rather than the current
   * one. Off by default: with it false, `/api/baseline/next` produces exactly
   * what it produced before phase 3, asserted by a flag-off test.
   *
   * Independent of the AI service's own `role_synthesis_target_enabled`, which
   * gates whether target levels get synthesized at all. Turning synthesis on
   * first warms the alias cache and fills the editorial queue while Risers
   * still see today's questions; this flag is what finally changes what they
   * are asked.
   */
  TARGET_ROLE_READINESS_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Start BullMQ workers inside this process. */
  WORKERS_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** Run Drizzle migrations + audit trigger at boot. Prod runs them as a CI job instead. */
  RUN_MIGRATIONS_ON_BOOT: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** Schedule the in-process nightly plan-selections cleanup. Prod uses Cloud Scheduler. */
  SCHEDULE_CLEANUP_ON_BOOT: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** Trust the first reverse proxy (Caddy / GCP load balancer) for req.ip. */
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** How many reverse-proxy hops to trust when deriving req.ip from
   * X-Forwarded-For — Express's `trust proxy` hop count. Default `1` matches
   * today's known path (Caddy on dev, one Cloud Run ingress hop on prod); if
   * prod's real path ever has more hops in front (e.g. Cloudflare + the GCP
   * load balancer), this needs to go up — as an env var, that's a config
   * change, not a code change + redeploy. */
  TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(1),
  /** Postmark server token for transactional email. Omit to disable email sending
   * (callers must handle the "not configured" case, e.g. an admin decision still
   * completes — the email is best-effort, not a precondition for the decision). */
  POSTMARK_SERVER_TOKEN: z.string().optional(),
  // Must be an address at a domain actually verified in Postmark's Sender Signatures
  // (lyftrr.com, DKIM + Return-Path verified — lyftrr.ai is NOT verified there and
  // will hard-fail every send). If this is already overridden on a deployed host,
  // confirm that value points at a verified domain too — this default alone can't fix it.
  POSTMARK_FROM_EMAIL: z.string().email().default('notifications@lyftrr.com'),
  /** APNs (Apple Push Notification service) — token-based auth key ("Auth Key .p8"),
   * generated at developer.apple.com -> Certificates, IDs & Profiles -> Keys. All four
   * must be set for push to send; omit any of them to leave push disabled (dispatch
   * still records the in-app notification, push is simply skipped and logged). */
  APNS_TEAM_ID: z.string().optional(),
  APNS_KEY_ID: z.string().optional(),
  /** Absolute path to the downloaded AuthKey_<APNS_KEY_ID>.p8 file. */
  APNS_SIGNING_KEY_PATH: z.string().optional(),
  /** iOS app bundle id — the APNs "topic" pushes are sent under. */
  APNS_BUNDLE_ID: z.string().optional(),
  APNS_ENVIRONMENT: z.enum(['development', 'production']).default('development'),
  /** FCM (Firebase Cloud Messaging) — Android push. Firebase Console -> Project
   * Settings -> Service Accounts -> Generate new private key. A separate Firebase
   * project from GOOGLE_APPLICATION_CREDENTIALS' Vertex AI/GCS project — omit to
   * leave Android push disabled (skipped and logged, same as APNs). */
  FCM_SERVICE_ACCOUNT_PATH: z.string().optional(),
  /** Protected root-admin account, bootstrapped idempotently on every deploy
   * (db/bootstrap/ensure-owner-account.ts). Omit either to skip owner bootstrap
   * entirely (e.g. local/test DBs). The password is only ever used at creation —
   * the owner changes it afterward via Clerk's existing self-service flow. */
  OWNER_EMAIL: z.string().email().optional(),
  OWNER_DEFAULT_PASSWORD: z.string().min(8).optional(),
  /** Self-serve "Delete Account" kill switch — surfaced to clients as
   * profile.isDeleteEnabled. Flip to false to hide the control platform-wide
   * (e.g. mobile team's own review gate) without a deploy touching any UI code. */
  DELETE_ACCOUNT_ENABLED: z.coerce.boolean().default(true),
  /**
   * LOCAL DEV ONLY. Creates the `users` row for a verified Clerk token when
   * one is missing, without calling Clerk's Backend API.
   *
   * On a local stack neither of the two normal provisioning paths can run:
   * Clerk's `user.created` webhook cannot reach `localhost`, and the lazy
   * fallback (`ensureUserFromClerk`) needs a Backend API key that a local
   * `.env` often does not have a valid one of. The result is that every
   * authenticated request 401s for a user who is plainly signed in.
   *
   * Deliberately NOT `z.coerce.boolean()`: that coerces the string "false"
   * to `true`, which is the wrong way round for a switch that must stay off
   * unless someone explicitly asks for it.
   */
  LOCAL_AUTO_PROVISION_USERS: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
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
