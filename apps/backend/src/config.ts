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
  /** 100ms template for webinar rooms (roles: host, speaker, attendee). Built-in webinar video is off until set. */
  HMS_WEBINAR_TEMPLATE_ID: z.string().optional(),
  // Microsoft Graph (Entra app, client-credentials) — webinar hosts can generate a Teams
  // meeting link. Feature is off unless tenant, client id and secret are all set.
  MS_GRAPH_TENANT_ID: z.string().optional(),
  MS_GRAPH_CLIENT_ID: z.string().optional(),
  MS_GRAPH_CLIENT_SECRET: z.string().optional(),
  /** Mailbox that organises every generated Teams meeting (needs a Teams + Exchange licence). */
  TEAMS_ORGANIZER_UPN: z.string().email().default('infra@lyftrr.ai'),
  // RazorPayX — same key pair as Razorpay; account number is the source balance for payouts
  RAZORPAYX_ACCOUNT_NUMBER: z.string().optional(),
  RAZORPAYX_WEBHOOK_SECRET: z.string().optional(),
  // Kill switch for real RazorPayX payouts (see DRIFT-071 — the account was
  // never actually live-provisioned, so every attempt fails). Defaults to
  // PAUSED (true) — fail-safe, same reasoning as REVENUECAT_ALLOW_SANDBOX's
  // comment below: only the literal string "false" turns it off, so a typo'd
  // or missing value can never accidentally un-pause real payouts. Enforced
  // centrally in releaseEscrow(), which every entry path (scheduled release,
  // admin retry, dispute-resolve, reversed re-release) already funnels through.
  RAZORPAYX_PAYOUTS_PAUSED: z.string().optional().transform((v) => v !== 'false'),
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
  // Zoho Books — centralizes GST invoices for Razorpay (real invoice, tax
  // computed by Zoho from ZOHO_BOOKS_COMPANY_STATE vs. the buyer's state) and
  // RevenueCat (a no-tax revenue record only — see lib/zoho-books.ts's header
  // comment for why). All optional: omit any of them to leave Zoho invoicing
  // disabled entirely (logged, not fatal) — safe to deploy before real
  // credentials exist.
  // Self Client (server-to-server, no user-facing OAuth) from Zoho API
  // Console: https://api-console.zoho.in (or .com/.eu per your Zoho DC) ->
  // create a Self Client -> scope ZohoBooks.fullaccess.all -> generate a
  // grant token -> exchange it once for a refresh token (see
  // lib/zoho-books.ts's header comment for the exact exchange steps).
  ZOHO_BOOKS_CLIENT_ID: z.string().optional(),
  ZOHO_BOOKS_CLIENT_SECRET: z.string().optional(),
  ZOHO_BOOKS_REFRESH_TOKEN: z.string().optional(),
  // Books -> Settings -> Organization Profile
  ZOHO_BOOKS_ORGANIZATION_ID: z.string().optional(),
  // Match your Zoho account's actual data center — most Zoho India accounts
  // are on .in; change if Lyftrr's Books org is on .com/.eu/.au instead.
  ZOHO_BOOKS_API_DOMAIN: z.string().default('https://www.zohoapis.in'),
  ZOHO_BOOKS_ACCOUNTS_DOMAIN: z.string().default('https://accounts.zoho.in'),
  // Lyftrr's own registered GST state, as a 2-letter Zoho state CODE (e.g.
  // "UP", not "Uttar Pradesh") — Zoho's invoice API rejects a full state
  // name outright ("Please provide a valid state code"). This is the "from"
  // side of every GST place-of-supply comparison lib/zoho-books.ts makes to
  // pick a tax_id (see ZOHO_BOOKS_GST_TAX_ID / ZOHO_BOOKS_IGST_TAX_ID below)
  // — confirmed against Lyftrr's real GSTIN 2026-09-18.
  ZOHO_BOOKS_COMPANY_STATE: z.string().default('UP'),
  // The Books line-item name every invoice is posted against — PLACEHOLDER,
  // ask Lyftrr's bookkeeper which existing item/account they want used so
  // this lands in the same place as the rest of their books.
  ZOHO_BOOKS_ITEM_NAME: z.string().default('Lyftrr Subscription Revenue'),
  // Zoho does NOT auto-switch a single tax_id between CGST+SGST and IGST by
  // place_of_supply — confirmed empirically 2026-09-18: submitting the
  // CGST+SGST tax GROUP's id for an interstate invoice is rejected ("IGST
  // has to be applied as this is an interstate transaction"). The caller
  // must pick the right one itself, which is why there are two ids:
  //   ZOHO_BOOKS_GST_TAX_ID  — the CGST+SGST tax GROUP (Books -> Settings ->
  //                            Taxes), used when place_of_supply === this
  //                            company's own state (an intra-state sale).
  //   ZOHO_BOOKS_IGST_TAX_ID — the plain IGST tax at the same rate, used for
  //                            every other state (an interstate sale).
  // Both omitted (or the applicable one for a given sale) posts with no tax
  // line — not correct for a real invoice; set both before treating any
  // invoice this produces as final.
  ZOHO_BOOKS_GST_TAX_ID: z.string().optional(),
  ZOHO_BOOKS_IGST_TAX_ID: z.string().optional(),
  // Single source of truth for Lyftrr's GST rate, so it's never a literal
  // "18" copy-pasted anywhere it needs to be reasoned about in app code
  // (e.g. splitting/backing out GST from a GST-inclusive amount before it
  // reaches Zoho). This does NOT drive the actual Zoho invoice math for
  // subscriptions — that's ZOHO_BOOKS_GST_TAX_ID/IGST_TAX_ID + is_inclusive_tax
  // above, which Zoho itself computes from. Keep this in sync with the real
  // rate configured on those tax IDs in Zoho if the government revises it.
  GST_RATE_PERCENT: z.coerce.number().positive().default(18),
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
  // ── Feed (posts / articles / comments) ─────────────────────────────────
  /** Only verified Lifters (verification_status.status = 'approved') may write articles. */
  FEED_ARTICLES_VERIFIED_LIFTERS_ONLY: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  /** Reports (distinct reporters) at which a post/comment is auto-hidden pending admin review. */
  FEED_REPORT_HIDE_THRESHOLD: z.coerce.number().int().positive().default(3),
  /** Max non-draft posts+articles one user may create per rolling hour. */
  FEED_POSTS_PER_HOUR: z.coerce.number().int().positive().default(10),
  FEED_MAX_IMAGES_PER_POST: z.coerce.number().int().positive().default(4),
  FEED_MAX_IMAGE_BYTES: z.coerce.number().int().positive().default(5242880),
  /** Lifetime of a signed image-upload URL. */
  FEED_UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  /** Public web origin used for canonical/share URLs of articles. */
  FEED_PUBLIC_BASE_URL: z.string().default('https://lyftrr.com'),
  /** Optional rule-based text-safety check run by the content-moderation worker (never blocks posting). */
  FEED_MODERATION_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  /** Seconds between scheduled-post safety sweeps (database is the source of truth). */
  FEED_SCHEDULE_SWEEP_SECONDS: z.coerce.number().int().positive().default(60),
  /** Anti-spam: accounts younger than this many days are "new" (0 disables the new-account rules). */
  FEED_NEW_ACCOUNT_DAYS: z.coerce.number().int().min(0).default(3),
  /** New (unverified) accounts may publish at most this many posts per rolling 24h. */
  FEED_NEW_ACCOUNT_POSTS_PER_DAY: z.coerce.number().int().positive().default(3),
  /** Max links in one post or comment (articles are exempt from the count but still blocklist-checked). */
  FEED_MAX_LINKS_PER_POST: z.coerce.number().int().min(0).default(3),
  /** Webinars: Lifters (and admins) host; Risers can only watch. `true` = Lifter must also be verified; `false` = any Lifter. */
  WEBINAR_HOSTS_VERIFIED_LIFTERS_ONLY: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  /** Paid webinars need checkout (not built yet). Keep false until payments are wired in. */
  WEBINAR_PAID_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** Registered people can open the join link this many minutes before the start. */
  WEBINAR_JOIN_EARLY_MINUTES: z.coerce.number().int().min(0).max(120).default(15),
  /** Max published upcoming webinars per host at a time (spam guard). */
  WEBINAR_MAX_UPCOMING_PER_HOST: z.coerce.number().int().positive().default(5),
  /** Seconds between reminder / follow-up sweeps. */
  WEBINAR_SWEEP_SECONDS: z.coerce.number().int().positive().default(60),
  /** Salt for hashing share-link visitors (no raw IP/UA stored). */
  FEED_VISITOR_HASH_SALT: z.string().default('lyftrr-feed'),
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
  /** Self-serve "Reset Account" kill switch (wipes career data, keeps the
   * identity row) — surfaced to clients as profile.isResetEnabled and
   * enforced server-side in requireSelfUserReset. Defaults to disabled:
   * DELETE /api/users/me/reset previously had no real gate at all (any
   * authenticated user could wipe their own data in any environment). Flip
   * to true only where self-serve reset is actually wanted (e.g. dev/QA) —
   * the always-admin-gated DELETE /api/users/:userId/reset path used by the
   * /reset-user QA tool is unaffected by this flag. */
  SELF_ACCOUNT_RESET_ENABLED: z.coerce.boolean().default(false),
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
