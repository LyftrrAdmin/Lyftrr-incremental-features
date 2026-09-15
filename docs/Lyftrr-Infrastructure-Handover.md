# Lyftrr Platform — Infrastructure Handover Document

> **Version 1.1 · 15 September 2026 · Prepared for client handover**
> *v1.1 changes: AI chat model → Gemini 3.5 Flash (all envs); prod Cloudflare now orange-cloud (proxied);
> dev VPS git auth → dedicated read-only deploy key; staging AI region/model baked; migration checkpoints refreshed.*
> Companion documents: [production-architecture-gcp.md](./production-architecture-gcp.md) (architecture & budget),
> [current-architecture-asbuilt.md](./current-architecture-asbuilt.md) (as-built reference),
> [prod-secrets-runbook.md](./prod-secrets-runbook.md) (credential map & cutover detail),
> [prod-migration-progress.md](./prod-migration-progress.md) (decision log),
> Lyftrr-Staging-Environment-Proposal.pdf (staging design & cost).
>
> **Security note:** this document lists where every credential *lives*, never the credential values
> themselves. Values are held in GCP Secret Manager (prod/staging) and in `.env` files on the dev VPS.

---

## 1. Environment overview

| | **Dev** | **Staging** | **Production** |
|---|---|---|---|
| Purpose | Fast feature iteration, QA | Release-candidate validation on prod-parity infra | Live users |
| Platform | Hostinger VPS (Docker Compose) | GCP Cloud Run (shared project) | GCP Cloud Run |
| Git branch | `develop` | promoted from `develop` (manual) | `main` |
| Deploy trigger | Auto on push to `develop` | Manual: Actions → "Deploy staging" → Run workflow | Auto on push to `main` |
| Frontend URL | lyftrr.ai domains (VPS/Caddy) | https://staging.lyftrr.com | https://app.lyftrr.com |
| API URL | lyftrr.ai domains (VPS/Caddy) | https://api-staging.lyftrr.com | https://api.lyftrr.com |
| Database | Postgres in Compose | Cloud SQL `lyftrr-staging-pg` (db-g1-small, zonal, no backups) | Cloud SQL `lyftrr-prod-pg` (1 vCPU/3.75GB, zonal, PITR + 14 backups) |
| Redis | In Compose | Memorystore `lyftrr-redis-staging` (1GB Basic) | Memorystore `lyftrr-redis` (1GB Basic) |
| Vendor keys | Test/dev tier | Test/dev tier (same as dev) | Test tier at launch; live-key "vendor wave" deferred post-launch |
| Default posture | Always on | **Asleep** (SQL stopped, services min-0) — wake for release testing | On during business hours; night mode overnight |

**Release flow:** `develop` (dev VPS soak) → **Staging (GCP, quality gate)** → `main` → Production.
Nothing new is attempted on production first: images, migrations, and pipeline steps run once on staging
(identical GCP infrastructure) before they touch live users.

## 2. GCP project

- **Project:** `lyftrr-492808` · **Region:** `asia-south1` (Mumbai) · Billing account `01A429-50F801-9F7F6F`
- **Infrastructure as Code:** Terraform in `infra/terraform/` (state in GCS bucket `lyftrr-terraform-state`).
  Terraform owns infra (network, SQL, Redis, LB, service *config*); the deploy pipelines own container *images*
  and runtime env; secret *values* are added out-of-band.
- **Shared plumbing** (paid once, used by prod + staging): VPC + Private Service Access, Cloud NAT,
  Global HTTPS Load Balancer (static IP **34.98.122.155**), Artifact Registry
  `asia-south1-docker.pkg.dev/lyftrr-492808/lyftrr` ({backend, frontend, ai} images).
- **DNS:** Cloudflare, zone lyftrr.com. Prod records (`app`, `api`) are now **proxied (orange cloud)** —
  traffic flows through Cloudflare (verified Sep-2026: they resolve to Cloudflare anycast IPs
  `104.26.x` / `172.67.x`, not the origin LB); staging records (`staging`, `api-staging`) were validated
  grey-cloud (certificate is issued).
  Certificates: `lyftrr-cert-2fd137` (prod domains) + `lyftrr-cert-staging` (staging domains), both
  Google-managed, attached side-by-side on the HTTPS proxy.
- **IAM:** managed via console (IAM & Admin). Current model: operator account holds infra-admin roles,
  backend lead holds project Editor + Cloud SQL admin (DB access via **Cloud SQL Studio only** — instances
  are private-IP; the public-IP/Auth-Proxy path was deliberately rejected), CI deploys via the
  `sa-lyftrr-deployer` service account using **keyless Workload Identity Federation** (no SA key files
  exist anywhere). Billing-account roles are separate from project roles and are granted by the
  billing-account admin.

## 3. Production inventory

**Cloud Run services** (all deployed from the same three images):

| Service | Role | Scaling | Notes |
|---|---|---|---|
| `lyftrr-api` | Express API (public via LB) | min 1 / max 5 | SSE timeout 3600s; ingress = LB only |
| `lyftrr-worker` | BullMQ workers (13 workers) | min 1 / max 1 | runs `dist/worker-main.js`; CPU always-on |
| `lyftrr-frontend` | Next.js | min 1 / max 3 | NEXT_PUBLIC_* baked at build time |
| `lyftrr-ai` | FastAPI AI service | min 0 / max 3 | ingress internal-only + app-level internal key |
| `lyftrr-ai-celery` | Celery worker | min 1 / max 1 | never scale above 1 |

**Cloud Run jobs:** `lyftrr-migrate` (Drizzle migrations + post-migration bootstrap: Discover plan,
owner account), `lyftrr-ai-migrate` (AI SQL migrations), `lyftrr-plan-selections-cleanup`
(nightly 02:00 UTC via Cloud Scheduler).

**Monitoring:** 2 uptime checks (app + api) and 6 alert policies (uptime, 5xx burst, SQL disk/memory,
Redis memory, background-job failures) → email channel. Budget alert at ₹26,500 (80% / 100%).

**Important env gates (backend config):** `WORKERS_ENABLED=false` on the API (workers run only in
`lyftrr-worker`), `RUN_MIGRATIONS_ON_BOOT=false` (migrations only via the job), `SCHEDULE_CLEANUP_ON_BOOT=false`
(Cloud Scheduler owns cleanup). The dev VPS runs with all three defaulting to true — same image, different posture.

## 4. Staging inventory

Mirror of production at the smallest tiers, fully isolated at the data layer (own SQL instance, own Redis,
own service accounts `sa-lyftrr-*-stg`, own secrets). Services: `lyftrr-{api,worker,frontend,ai,ai-celery}-staging`
(all min-0), jobs `lyftrr-migrate-staging` / `lyftrr-ai-migrate-staging`.

- Deploy: GitHub Actions → **"Deploy staging (manual promote → Cloud Run)"** → Run workflow → branch `develop`.
  Wake the staging DB first (see §7) — the migration step fails against a stopped database.
- Staging deliberately has **no Postmark key**: the email provider reports unconfigured and all email
  sends are skipped (decision 26-Aug, preserves the Postmark free-tier quota for prod).
- Staging AI uses the same Vertex project/region; `LLM_CHAT_PROVIDER=vertex` and
  `GEMINI_CHAT_MODEL=gemini-3.5-flash` are set in Terraform for both AI services, and
  `GOOGLE_CLOUD_LOCATION=asia-south1` is now baked on `lyftrr-ai-celery-staging` too (it was missing —
  and Gemini 3.5 Flash is served **only** in asia-south1, so model and region must stay in lockstep).
  See Known issues §9 for why `LLM_CHAT_PROVIDER` matters.
- Langfuse tracing on staging: currently off (optional; enable by copying the prod pattern with
  `LANGFUSE_TRACING_ENVIRONMENT=staging`).

## 5. Credentials & secrets inventory

### 5.1 GCP Secret Manager — production (values live ONLY here)

| Secret | Used by | Purpose |
|---|---|---|
| `lyftrr-database-url` | api, worker, ai | Postgres URL (Terraform-composed; password never leaves GCP) |
| `lyftrr-redis-url` | api, worker, ai | Redis URL incl. AUTH (recomposed whenever Redis is recreated) |
| `clerk-secret-key` | api, worker, frontend | Clerk PROD instance sk_live |
| `clerk-webhook-secret` | api | Svix signing secret for the prod Clerk endpoint |
| `razorpay-key-secret` | api, worker | Razorpay TEST-mode secret (live keys = vendor wave) |
| `razorpay-webhook-secret` / `razorpayx-webhook-secret` | api | Webhook signing secrets (pre-registered) |
| `hms-secret` / `hms-webhook-secret` | api | 100ms server secret + webhook secret |
| `linkedin-client-secret` | api | LinkedIn OAuth (connect flow) |
| `ai-internal-api-key` | api, worker, ai | Backend↔AI shared auth key |
| `bull-board-password` | api | BullMQ dashboard (user `admin`) |
| `postmark-server-token` | api, worker | Postmark server token (`POSTMARK_FROM_EMAIL=notifications@lyftrr.com`) |
| `langfuse-secret-key` | ai | Langfuse Core (US region), shared project, env tag `production` |
| `owner-default-password` | worker (migrate job) | Bootstrap password for the protected owner account (`OWNER_EMAIL=owner@lyftrr.com`); change after first login |
| `lyftrr-fcm-sa` / `lyftrr-apns-key` | api, worker (file mounts) | Push-notification credentials (FCM JSON, APNs .p8 key `X7S3BVL3UB`) |

Handover snapshot: `.env.prod` at repo root (gitignored) mirrors these values with per-consumer comments —
regenerate from Secret Manager after any rotation (the Redis URL changes at every wake that recreates Redis).

### 5.2 Secret Manager — staging

Same names with `-staging` suffix (13 secrets; **no postmark**). `lyftrr-database-url-staging` /
`lyftrr-redis-url-staging` are Terraform-composed; Clerk/Razorpay hold the **dev/test** keys;
`ai-internal-api-key-staging` and `bull-board-password-staging` are freshly generated (never shared with prod).

### 5.3 GitHub repository configuration (Settings → Actions)

Variables (non-secret): `PROD_DEPLOY_ENABLED=true`, `GCP_WIF_PROVIDER`, `GCP_DEPLOYER_SA`,
`PROD_NEXT_PUBLIC_API_URL`, `PROD_NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `PROD_NEXT_PUBLIC_RAZORPAY_KEY_ID`.
Staging equivalents are inlined in `deploy-staging.yml` (all three are public-by-design values).
There are **no cloud credentials in GitHub** — deploys authenticate via Workload Identity Federation.

### 5.4 Dev VPS

Host `88.222.241.77`, repo at `/home/Lyftrr`. Credentials in `.env` files per app
(`apps/backend/.env`, `apps/frontend/.env`, `apps/AI/.env`) — Clerk dev instance keys, Razorpay dev test
keys, Langfuse keys, etc.; `apps/AI/.env` now also sets `GEMINI_CHAT_MODEL=gemini-3.5-flash` and
`GOOGLE_CLOUD_LOCATION=asia-south1` (switched from us-central1 so 3.5 is reachable). Deployed by
`deploy-develop.yml` over SSH on every `develop` push. On the VPS, `git fetch`/`pull` authenticates to
GitHub with a **dedicated read-only deploy key** (`~/.ssh/lyftrr_deploy`, registered under the repo's
**Deploy keys**) via a scoped SSH alias `github-lyftrr` — not any individual's personal account, so dev
deploys survive team-membership changes.

### 5.5 Vendor accounts

| Vendor | Instance / mode | Notes |
|---|---|---|
| Clerk | PROD instance on lyftrr.com (live keys, Google + LinkedIn SSO) · DEV instance `destined-newt-62` (dev + staging) | Prod webhook endpoint registered; **verify `user.created` is subscribed** (see §9). Apple sign-in pending |
| Razorpay | TEST mode (two accounts: one wired to prod, dev account wired to dev + staging) | Live KYC + key swap = vendor wave; plans must be re-created in live mode (IDs change) |
| RazorpayX | Test | Live activation is the slowest vendor step — file first when the wave starts |
| Postmark | Production server token on prod | Sender `notifications@lyftrr.com` — confirm sender-signature/DKIM before relying on email |
| 100ms | Free tier / dev template | Production template = vendor wave |
| Langfuse | Core plan, US region (`us.cloud.langfuse.com`), single project "Lyftrr" | Environment tags separate `production` / `default` (dev) traces |
| Cloudflare | Free plan, DNS for lyftrr.com; **prod `app`/`api` now proxied (orange-cloud)** | Pro/WAF rules = vendor wave; orange-cloud now mitigates the CF-Connecting-IP spoof risk (§9 #5) |
| Google Cloud / Vertex AI | Project `lyftrr-492808`, **Gemini 3.5 Flash** in asia-south1 (set via `GEMINI_CHAT_MODEL` on `ai`+`ai-celery` in every env; 3.5 is asia-south1-only) | Quota increase request recommended before scale-up |
| Google/LinkedIn OAuth | Redirects via `clerk.lyftrr.com` (prod) | LinkedIn connect uses `api.lyftrr.com` redirect |

## 6. CI/CD

| Workflow | Trigger | What it does |
|---|---|---|
| `deploy-develop.yml` | push to `develop` | SSH deploy to dev VPS; on the VPS `git fetch` uses a dedicated read-only **deploy key** (repo Deploy keys) via SSH alias `github-lyftrr` |
| `deploy-staging.yml` | manual (workflow_dispatch, run from `develop`) | build `staging-<sha>` images → staging migrations → deploy 5 staging services → health smoke |
| `deploy-prod.yml` | push to `main` (gated on `PROD_DEPLOY_ENABLED`) | CI build/lint → build 3 images → **migrations before deploy** → deploy 5 services → LB health smoke |

Proven end-to-end: first pipeline production deploy 25-Aug; multiple team-triggered deploys since.
Manual/emergency deploy pattern (Cloud Build + `gcloud run deploy`) is documented in the secrets runbook.

## 7. Operations

### Night mode / wake (cost control)

Nightly saving ≈ ₹350–500. Everything is `gcloud`-only (runnable from Cloud Shell by anyone with Editor):

**Prod sleep:** 4 services → `--min-instances=0` (api, worker, frontend, ai-celery) · SQL
`lyftrr-prod-pg` → activation-policy NEVER · disable the 2 noisy alert policies (uptime
`13205501559444423532`, 5xx `11799955023564784190`). **Prod wake:** reverse order; SQL takes 3–5 min;
verify both domains return 200.

**Staging sleep: STOP THE SQL INSTANCE ONLY** (`lyftrr-staging-pg` → NEVER). Services are already min-0.
⛔ **Never destroy the staging Redis via targeted Terraform** — a 26-Aug incident proved the dependency
chain reaches the *shared* load balancer and takes production down (~8 min outage). Redis (prod and
staging) simply stays up; that is the accepted cost of safety.

### Clean-database bring-up (learned on staging, applies to any future environment/DR)

1. Migrations must be applied **in historical checkpoints**, not all at once — Drizzle runs pending
   migrations in one transaction and Postgres forbids using a newly added enum value in the same
   transaction (error 55P04). Proven checkpoint chain: `manual-dc948a9` (→0053) → `manual-0eeed8b` (→0057)
   → `manual-6359249` (→0062) → current prod sha → latest (backend migrations now through **0077**, AI
   `infra/sql` through **012** as of Sep-2026; apply any new checkpoints the same historical way).
2. Seed the skills catalog (`node dist/db/scripts/seed-skills.js` via migrate-job command override — remember to revert the command).
3. The Discover plan and owner account are ensured automatically by the migrate job's post-migration bootstrap.

### Where to look

- **Logs:** Cloud Run → service/job → Logs (backend uses pino JSON with request-class labels; AI logs `llm.tracing.langfuse_ready` on boot).
- **AI traces:** Langfuse → project Lyftrr → filter Environment = `production`.
- **Queues:** Bull Board on the API (`admin` / secret `bull-board-password`).
- **DB:** Cloud SQL Studio (browser) with the dedicated admin DB user; instances have no public IP.

## 8. Cost summary (INR, indicative)

- Approved prod budget: **₹19,500–26,500/month** (GCP) + third-party ≈ ₹0 at launch (test tiers; vendor wave adds ~₹7.5–8.5k/mo later).
- Staging adds ≈ **₹4,000–5,000/month** in the on-demand pattern (sleeps by default; Redis always on).
- Night mode reduces overnight burn to ≈ ₹165–235/day across both environments.
- **AI model note (Sep-2026):** chat model moved from Gemini 2.5 → **3.5 Flash** — roughly **3.6×** the
  per-request cost on current usage (~₹0.8 → ~₹2.9 per 1,000 trajectories, output-token driven). Usage-based,
  outside the fixed GCP budget above; watch as volume grows.
- Full month-by-month scaling model: `Lyftrr-Sizing-Calculator.html` + capacity plan PDF.

## 9. Known issues & pending items

| # | Item | Owner | Status |
|---|---|---|---|
| 1 | **User deletion broken app-wide** — `audit_logs` immutability trigger rolls back deletes; Clerk `user.deleted` webhook returns 500 (seen again 27-Aug) | Backend team | Open. Manual cleanup SQL in the secrets runbook |
| 2 | Clerk prod endpoint event subscriptions — ensure `user.created` (and related events) are subscribed; without it new signups get "Failed to save your role" | Client/ops | Verify in Clerk dashboard |
| 3 | Postmark sender `notifications@lyftrr.com` — sender-signature/DKIM verification + first end-to-end email test | Client/ops | Pending |
| 4 | `RATE_LIMIT_DEBUG_LOG=true` + temporary debug logging in rate-limit middleware | Backend team | Remove after CF-Connecting-IP validation |
| 5 | Rate-limit keying trusts `CF-Connecting-IP` — **orange-cloud (proxy) is now enabled on prod `app`/`api`** (verified Sep-2026), so the header is set by Cloudflare and no longer client-spoofable from the open internet. Residual: restrict the origin LB to accept only Cloudflare IP ranges | Backend team | Largely mitigated; origin-IP allowlist still recommended |
| 6 | `RATE_LIMIT_ALLOWLIST` env on prod API (load-test IPs) | Ops | Remove after the load-test window |
| 7 | Owner account default password | Client | Change after first login |
| 8 | Postmark token intentionally removed from prod **worker** but still present on prod **api** | Backend team + ops | Confirm intended split (API sends verification emails) |
| 9 | Vendor wave (Razorpay/RazorpayX live, Clerk SMS/Pro, Cloudflare Pro, 100ms prod, Apple sign-in) | Client | Deferred by decision; RazorpayX first |
| 10 | Load test (k6 plan finalised; allowlist ready) | Backend team + ops | Awaiting slot |
| 11 | Staging smoke sign-off (signup, trajectory, SSE, payments test-mode) | QA | In progress |

## 10. Document index

| Document | Purpose |
|---|---|
| `docs/production-architecture-gcp.md` (+ PDF v1.2) | Approved architecture & budget |
| `docs/current-architecture-asbuilt.md` (+ PDF) | As-built reference with sequence diagrams |
| `docs/prod-secrets-runbook.md` | Full credential map, cutover order, env-gate cheat sheet, manual cleanup SQL |
| `docs/prod-migration-progress.md` | Complete decision log of the migration |
| `docs/event-runbook.md` | High-traffic event playbook |
| `Lyftrr-Staging-Environment-Proposal.pdf` | Staging design, parity model, costs |
| `docs/Lyftrr-Capacity-Scaling-Plan.pdf` + `Lyftrr-Sizing-Calculator.html` | Capacity & scaling model |
| `docs/Aztra-Production-Delivery-Runbook-Lyftrr.pdf` | Delivery runbook (13-Aug edition; superseded where this document differs) |
