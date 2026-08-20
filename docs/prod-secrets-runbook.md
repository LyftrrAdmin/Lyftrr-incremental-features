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
| `langfuse-secret-key` | LLM tracing | Langfuse Core → project "Lyftrr" (Santosh's Org, US region) → Settings → API Keys — **v2 loaded 2026-08-20** | ai |
| `lyftrr-fcm-sa` | Firebase Admin SDK service-account JSON (Android push) | Firebase console (project `lyftrr-2aebd`) → service accounts — same file dev uses at `apps/backend/secrets/lyftrr-fcm-sa.json` | api, worker — **mounted as FILE**, loaded 2026-08-14 |
| `lyftrr-apns-key` | APNs signing key `.p8` (iOS push, key ID `X7S3BVL3UB`) | Apple Developer → Keys — same file dev uses at `apps/backend/secrets/lyftrr-apns-key.p8` | api, worker — **mounted as FILE**, loaded 2026-08-14 |

**Push-notification mount step (run at a wake / next deploy — services must be up):**

```
gcloud run services update lyftrr-api  --region=asia-south1 \
  --update-secrets=/secrets/fcm/lyftrr-fcm-sa.json=lyftrr-fcm-sa:latest \
  --update-secrets=/secrets/apns/lyftrr-apns-key.p8=lyftrr-apns-key:latest \
  --update-env-vars=FCM_SERVICE_ACCOUNT_PATH=/secrets/fcm/lyftrr-fcm-sa.json,APNS_SIGNING_KEY_PATH=/secrets/apns/lyftrr-apns-key.p8,APNS_KEY_ID=X7S3BVL3UB,APNS_TEAM_ID=<from dev .env>,APNS_BUNDLE_ID=<from dev .env>,APNS_ENVIRONMENT=<development|production, match app build>
# repeat for lyftrr-worker (notification-dispatch worker sends the pushes)
```

Note: two separate mount directories (`/secrets/fcm/`, `/secrets/apns/`) — Cloud Run mounts one secret volume per path. `APNS_TEAM_ID` / `APNS_BUNDLE_ID` values come from the backend team's dev `.env` (they are not in Secret Manager — plain config).

**Langfuse tracing — ✅ APPLIED 2026-08-20 (lyftrr-ai revision 00013):**

Decision 2026-08-20: prod shares the dev Langfuse project "Lyftrr" (Santosh's Org, Core, US region) — traces are separated by the SDK-v3 `LANGFUSE_TRACING_ENVIRONMENT` env var (prod=`production`, dev=`default`), no code change. A dedicated "Lyftrr-Prod" project was considered and deferred (org-scoped admin API is not available on Core; UI-created project remains a 5-min option later — new keys → secret v3 + env update).

Applied config (already live on lyftrr-ai; Terraform does not manage these env vars, so a `terraform apply` may show drift — re-apply with the command below if a future apply strips them):

```
gcloud run services update lyftrr-ai --region=asia-south1 \
  --update-secrets=LANGFUSE_SECRET_KEY=langfuse-secret-key:latest \
  --update-env-vars=LLM_TRACING_ENABLED=true,LANGFUSE_PUBLIC_KEY=pk-lf-f3118b89-9fdc-403d-9f75-6e0c68605c27,LANGFUSE_BASE_URL=https://us.cloud.langfuse.com,LANGFUSE_TRACING_ENVIRONMENT=production,CORS_ORIGINS=https://app.lyftrr.com
```

Verified 2026-08-20: AI logs show `llm.tracing.langfuse_ready`; the stale CORS origin (prod-app.lyftrr.com) was fixed to app.lyftrr.com in the same revision. To confirm traces: trigger any AI flow and filter `environment = production` in the Langfuse UI.

**Non-secret config** (plain env vars / GitHub Actions variables, not Secret Manager): `RAZORPAY_KEY_ID`, `RAZORPAYX_ACCOUNT_NUMBER`, `CLERK_PUBLISHABLE_KEY`, `HMS_ACCESS_KEY`, `HMS_TEMPLATE_ID`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_REDIRECT_URI`, `GCS_BUCKET`, `GCS_PRIVATE_BUCKET` (private bucket, signed URLs — API SA needs `iam.serviceAccountTokenCreator` on itself, in Terraform), `AI_SERVICE_URL`, `FRONTEND_URL`, `NEXT_PUBLIC_*` (baked at frontend build), Vertex project/location, `LANGFUSE_PUBLIC_KEY`.

## Dashboard changes at cutover (do immediately after DNS switch)

| # | Dashboard | Change |
|---|---|---|
| 1 | Clerk (production instance) | Webhook endpoint → `https://api.lyftrr.ai/api/webhooks/clerk`; **event subscriptions MUST include `user.created`, `user.updated`, `user.deleted`, `session.created`** (found missing `user.created` on 2026-08-20 — new signups got no DB row, role save 404'd); allowed origins + custom domain `app.lyftrr.ai`; email OTP **ON**; JWT template recreated |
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

## Known issues & manual procedures

**User deletion is broken app-wide (found 2026-08-20, reported to backend team):** `DELETE FROM users` fires `ON DELETE SET NULL` on `audit_logs.actor_user_id`, which the `audit_logs_immutable` append-only trigger (migration 0002) rejects — the whole delete rolls back and the Clerk `user.deleted` webhook 500s (Clerk keeps retrying). Until the backend fix lands (trigger allows FK-driven cascades, or users move to soft-delete), removing a user requires manual SQL.

**Manual user cleanup (Cloud SQL Studio only — DB is private-IP, no proxy/public access by policy):**
Console → SQL → `lyftrr-prod-pg` → Cloud SQL Studio → login `purush_admin`, database `lyftrr`:

```sql
SET ROLE lyftrr_app;
ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_immutable;
DELETE FROM users WHERE clerk_id = '<clerk_user_id>';
ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_immutable;
```

Re-enable the trigger immediately — it is a SOC 2 control. Delete the user in the Clerk dashboard as well (order doesn't matter; the webhook 500 is harmless once the row is gone). If the person needs to sign up again, do the Clerk delete first so their email is free on both sides.

## Rollback

DNS revert in Cloudflare → traffic back on the VPS within minutes. Webhook URLs must be reverted in the same dashboards (step table above, reverse order). Database: prod is clean-start, so no data reconciliation with dev is ever needed.
