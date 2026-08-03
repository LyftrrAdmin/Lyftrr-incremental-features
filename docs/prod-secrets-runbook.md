# Production Secrets & Cutover Runbook

> Who owns which credential, where it goes, and the exact order at cutover.
> Secret VALUES are never committed, never pasted in chat/tickets — they go straight
> into Secret Manager: `echo -n "<value>" | gcloud secrets versions add <name> --data-file=-`

## Secret inventory

| Secret Manager name | What it is | Where to get it | Consumed by |
|---|---|---|---|
| `lyftrr-database-url` | Postgres connection string | **auto-created by Terraform** (generated password + private IP) | api, worker, ai, jobs |
| `lyftrr-redis-url` | Redis URL with AUTH | **auto-created by Terraform** | api, worker, ai, celery |
| `clerk-secret-key` | Clerk live `sk_live_…` | Clerk dashboard → production instance → API keys | api |
| `clerk-webhook-secret` | svix signing secret | Clerk dashboard → Webhooks → endpoint for `https://api.lyftrr.ai/api/webhooks/clerk` | api |
| `razorpay-key-secret` | Razorpay live key secret | Razorpay dashboard (live mode) → API keys | api, worker |
| `razorpay-webhook-secret` | Webhook signing secret | Razorpay dashboard → Webhooks → endpoint `/api/webhooks/razorpay` | api |
| `razorpayx-webhook-secret` | Payout webhook secret | RazorpayX dashboard → Webhooks → `/api/webhooks/razorpayx` | api |
| `hms-secret` | 100ms app secret (JWT signing) | 100ms dashboard → production app | api |
| `hms-webhook-secret` | 100ms webhook header value | 100ms dashboard → Webhooks → `/api/webhooks/100ms` | api |
| `linkedin-client-secret` | LinkedIn OAuth app secret | LinkedIn Developer Console (prod app) | api |
| `ai-internal-api-key` | Shared backend↔AI key | generate: `openssl rand -hex 32` | api, worker, ai |
| `bull-board-password` | /admin/queues basic auth | generate strong password | api |
| `postmark-server-token` | Transactional email | Postmark → production server → API tokens | api (once email lands) |
| `langfuse-secret-key` | LLM tracing | Langfuse Core project settings | ai |

**Non-secret config** (plain env vars / GitHub Actions variables, not Secret Manager): `RAZORPAY_KEY_ID`, `RAZORPAYX_ACCOUNT_NUMBER`, `CLERK_PUBLISHABLE_KEY`, `HMS_ACCESS_KEY`, `HMS_TEMPLATE_ID`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_REDIRECT_URI`, `GCS_BUCKET`, `GCS_PRIVATE_BUCKET` (private bucket, signed URLs — API SA needs `iam.serviceAccountTokenCreator` on itself, in Terraform), `AI_SERVICE_URL`, `FRONTEND_URL`, `NEXT_PUBLIC_*` (baked at frontend build), Vertex project/location, `LANGFUSE_PUBLIC_KEY`.

## Dashboard changes at cutover (do immediately after DNS switch)

| # | Dashboard | Change |
|---|---|---|
| 1 | Clerk (production instance) | Webhook endpoint → `https://api.lyftrr.ai/api/webhooks/clerk`; allowed origins + custom domain `app.lyftrr.ai`; email OTP **ON**; JWT template recreated |
| 2 | Razorpay (live) | Webhook → `https://api.lyftrr.ai/api/webhooks/razorpay` (fresh secret); plans re-created in live mode; plan IDs synced to `plans` table |
| 3 | RazorpayX | Payout webhook → `https://api.lyftrr.ai/api/webhooks/razorpayx` |
| 4 | 100ms (production app) | Webhook → `https://api.lyftrr.ai/api/webhooks/100ms` + custom header configured |
| 5 | LinkedIn Developer Console | Authorized redirect → `https://api.lyftrr.ai/api/auth/linkedin-connect/callback` |
| 6 | Google/Apple OAuth (via Clerk) | Production redirect URIs per Clerk's production-instance values |
| 7 | Cloudflare | A records `app` + `api` → LB IP (`terraform output load_balancer_ip`), low TTL first, Full-strict |

## Environment gate cheat-sheet (who sets what)

| Env var | VPS/dev (default) | Prod api | Prod worker | Prod jobs |
|---|---|---|---|---|
| `WORKERS_ENABLED` | true | **false** | (n/a — worker-main) | n/a |
| `RUN_MIGRATIONS_ON_BOOT` | true | **false** | **false** | n/a (migrate.js is explicit) |
| `SCHEDULE_CLEANUP_ON_BOOT` | true | **false** | **false** | n/a |
| `TRUST_PROXY` | true | true | true | n/a |
| `SKIP_DB_MIGRATIONS` (AI) | unset/1 per compose | — | — | ai service + celery: **1** |

## Rollback

DNS revert in Cloudflare → traffic back on the VPS within minutes. Webhook URLs must be reverted in the same dashboards (step table above, reverse order). Database: prod is clean-start, so no data reconciliation with dev is ever needed.
