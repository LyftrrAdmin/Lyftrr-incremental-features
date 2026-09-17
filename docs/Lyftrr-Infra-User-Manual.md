# Lyftrr Infrastructure — User Manual

## 1. What you are looking at

Lyftrr is a mentorship / career-growth platform. One Git monorepo (`LyftrrAdmin/Lyftrr`) contains every deployable piece:

| Piece | Tech | What it does |
|---|---|---|
| `apps/frontend` | Next.js 16 | The web app users see (app.lyftrr.com) |
| `apps/backend` | Express + Drizzle ORM + BullMQ | REST API, auth, payments, notifications (api.lyftrr.com) |
| `apps/backend` (worker mode) | Same image, different entrypoint | Background jobs — emails, payouts, escrow, reminders |
| `apps/AI` | FastAPI + Celery | Trajectory generation, baselines, summaries (Vertex AI Gemini) |
| `libs/*` | TypeScript | Shared auth/constants/types |
| `infra/terraform` | Terraform | The entire GCP production + staging infrastructure as code |

One PostgreSQL 16 database (with pgvector) and one Redis serve each environment. Everything below runs in GCP project **`lyftrr-492808`**, region **asia-south1 (Mumbai)**.

<div class="diagram">
<div class="dg-title">The system at a glance</div>
<div class="flow">
  <div class="node user">Users<br><small>browser / mobile</small></div>
  <div class="arrow">→</div>
  <div class="node cf">Cloudflare<br><small>DNS + proxy + DDoS</small></div>
  <div class="arrow">→</div>
  <div class="node gcp">GCP Load Balancer<br><small>+ Cloud Armor</small></div>
  <div class="arrow">→</div>
  <div class="node app">Cloud Run<br><small>frontend · api · ai</small></div>
  <div class="arrow">→</div>
  <div class="node data">Cloud SQL · Redis<br><small>private VPC only</small></div>
</div>
</div>

## 2. The three environments

| | Dev | Staging | Production |
|---|---|---|---|
| Where | Hostinger VPS (88.222.241.77) | GCP Cloud Run | GCP Cloud Run |
| URL | lyftrr.ai | staging.lyftrr.com / api-staging.lyftrr.com | app.lyftrr.com / api.lyftrr.com |
| Deploys from | `develop` branch, automatic on push | `develop` branch, manual button | `main` branch, automatic on merge |
| Database | Postgres on VPS + `lyftrr-dev-pg` (public IP, allowlisted) | `lyftrr-staging-pg` (private IP) | `lyftrr-prod-pg` (private IP) |
| Vendors | test keys everywhere | test keys, emails disabled | **live Razorpay**, live Clerk; Postmark pending verify |
| Normal state | always on | **asleep** (SQL stopped, services scale-to-zero) — woken for test windows | always on (slept manually in quiet periods) |

**Code flows one way:** feature branch → `develop` (auto-deploys to dev VPS) → staging deploy button (test window) → PR `develop` → `main` (auto-deploys to production).

<div class="diagram">
<div class="dg-title">Release path</div>
<div class="flow">
  <div class="node">feature branch<br><small>PR + CI gate</small></div>
  <div class="arrow">→</div>
  <div class="node">develop<br><small>auto → dev VPS</small></div>
  <div class="arrow">→</div>
  <div class="node">staging<br><small>manual promote button</small></div>
  <div class="arrow">→</div>
  <div class="node prod">main<br><small>auto → production</small></div>
</div>
</div>

## 3. Production architecture

Five Cloud Run services sit behind one global HTTPS load balancer. Only the frontend and API are reachable from outside; everything else is internal.

| Service | Ingress | Min instances | Role |
|---|---|---|---|
| `lyftrr-frontend` | via LB only | 1 | Next.js pages |
| `lyftrr-api` | via LB only | 1 | REST API + webhooks + SSE streams |
| `lyftrr-worker` | internal only | 1 | BullMQ background workers (20+ queues) |
| `lyftrr-ai` | internal only | 0 | FastAPI — called by the API service internally |
| `lyftrr-ai-celery` | internal only | 1 | Celery workers for long AI tasks |

Plus three Cloud Run **jobs**: `lyftrr-migrate` (backend DB migrations), `lyftrr-ai-migrate` (AI SQL migrations), `lyftrr-plan-selections-cleanup` (nightly at 02:00 UTC via Cloud Scheduler).

<div class="diagram">
<div class="dg-title">Production request flow</div>
<div class="flow vert">
  <div class="band"><b>Edge</b> — Cloudflare proxy (orange-cloud): TLS to visitors, DDoS shield, real client IP in <code>CF-Connecting-IP</code></div>
  <div class="varrow">↓ &nbsp;only Cloudflare IPs pass</div>
  <div class="band"><b>GCP global LB</b> (34.98.122.155) — Cloud Armor policy <code>lyftrr-cf-only</code> rejects non-Cloudflare sources (403); Cloudflare Origin CA cert (valid to 2041) terminates TLS</div>
  <div class="varrow">↓ &nbsp;host rules: app.* → frontend · api.* → api · staging.* → staging services</div>
  <div class="band"><b>Cloud Run</b> — frontend / api answer; api calls AI service internally (app-key auth); workers and celery consume queues</div>
  <div class="varrow">↓ &nbsp;private VPC (no public IPs)</div>
  <div class="band"><b>Data</b> — Cloud SQL Postgres 16 + pgvector (10.57.x.x) · Memorystore Redis 1GB (BullMQ, Celery broker, SSE pub/sub, caches, rate limits)</div>
</div>
</div>

**Why you cannot reach things directly:**

- `curl https://34.98.122.155` → **403** — Cloud Armor only accepts Cloudflare's published IP ranges.
- `lyftrr-api-xxxx.run.app` → refused — ingress is load-balancer-only.
- The databases have **no public IP at all**; access is via Cloud SQL Studio in the console (or the app itself).

## 4. Security layers (defence in depth)

| Layer | What it blocks | Where configured |
|---|---|---|
| Cloudflare proxy | DDoS, bots, exposes no origin IP | Cloudflare dashboard (DNS orange-cloud, Full-strict SSL) |
| Cloud Armor `lyftrr-cf-only` | Any traffic not from Cloudflare (403) | `infra/terraform/cloud-armor.tf` |
| Cloud Run ingress | Direct-to-service calls | `cloudrun-services.tf` |
| Clerk JWT verification | Unauthenticated API calls (401) — token cryptographically verified per request | backend middleware |
| Webhook signatures | Forged vendor callbacks | raw-body routes for Clerk / Razorpay / RazorpayX / 100ms |
| Rate limiting (Redis-backed) | Brute force per real client IP | `apps/backend/src/middleware/rate-limit.ts` |
| Internal app key | Rogue calls to the AI service | `AI_INTERNAL_API_KEY` header check |
| Secret Manager | Credentials in code/env files | all live secrets; services reference `:latest` |
| CI security scan | Vulnerable patterns reaching main | Semgrep in `.github/workflows/ci.yml` |

**Two dates to remember:** the Cloudflare Origin certificate lasts until **2041** (no action needed), but the two old Google-managed certificates still attached to the proxy must be **removed before 10 Nov 2026** (they can no longer renew behind the proxy — see the note in `loadbalancer.tf`).

## 5. Data stores

- **Cloud SQL** `lyftrr-prod-pg` — Postgres 16 + pgvector, private IP, automated backups + PITR. Schema is owned by Drizzle migrations in `apps/backend/src/db/migrations/*.sql`, applied by the `lyftrr-migrate` job **before** new code is rolled out on every deploy. The AI service keeps its own tables via `infra/sql/*.sql` through `lyftrr-ai-migrate`.
- **Memorystore Redis** (1GB, Basic) — BullMQ queues (`bull:` prefix), Celery broker, SSE pub/sub channels (`trajectory:events:{userId}`), caches and rate-limit counters. Contents are disposable; the instance can be destroyed and recreated (prod night-mode does exactly this — **never do it for staging**, its Redis is wired into the shared load balancer's Terraform dependencies).
- **GCS buckets** — public assets (read-only to the world) and a private bucket served via signed URLs.
- **Migration rule of thumb:** never edit an applied migration; add a new one. A brand-new database must be built by chaining the historical checkpoint images (see Operations Manual §6) because Postgres cannot use a new enum value in the same transaction that created it.

## 6. CI/CD

Everything deploys from GitHub Actions with **keyless auth** (Workload Identity Federation — no service-account keys exist anywhere).

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | every PR to develop/main + weekly | ESLint + typecheck (blocking); unit tests vs real Postgres/Redis containers; Semgrep security scan (report) |
| `deploy-develop.yml` | push to `develop` | lint/build, then SSH + docker compose on the dev VPS |
| `deploy-staging.yml` | manual button | builds `staging-<sha>` images from develop, runs both migrate jobs, deploys 5 staging services |
| `deploy-prod.yml` | merge to `main` | builds images, runs `lyftrr-migrate` + `lyftrr-ai-migrate`, rolls all 5 services, updates cleanup job, smoke-checks `/health` |

<div class="diagram">
<div class="dg-title">Production deploy pipeline (automatic on merge to main)</div>
<div class="flow">
  <div class="node">lint + build<br><small>quality gate</small></div>
  <div class="arrow">→</div>
  <div class="node">docker build ×3<br><small>backend · frontend · ai</small></div>
  <div class="arrow">→</div>
  <div class="node warn">migrations<br><small>fail = deploy stops</small></div>
  <div class="arrow">→</div>
  <div class="node">roll 5 services<br><small>image only — env owned by Terraform</small></div>
  <div class="arrow">→</div>
  <div class="node ok">smoke<br><small>/health via LB</small></div>
</div>
</div>

Frontend gotcha: `NEXT_PUBLIC_*` values (API URL, Clerk publishable key, Razorpay key id) are **baked at build time** from GitHub repository *variables*. Changing them in Cloud Run env does nothing — update the GitHub variable and re-run the deploy workflow.

## 7. Daily operations

The full command reference lives in the **Operations Manual** (companion PDF). The short version:

**Production sleep / wake** (cost control in quiet periods)

```
# sleep: 4 services to min-0, stop SQL, silence the 2 noisy alerts
# wake:  reverse it — SQL first
gcloud sql instances patch lyftrr-prod-pg --activation-policy=ALWAYS
gcloud run services update lyftrr-api      --min-instances=1 --region=asia-south1
gcloud run services update lyftrr-worker   --min-instances=1 --region=asia-south1
gcloud run services update lyftrr-frontend --min-instances=1 --region=asia-south1
gcloud run services update lyftrr-ai-celery --min-instances=1 --region=asia-south1
# then re-enable the two alert policies and check /health on both domains
```

**Staging wake / sleep** — staging sleeps by default; only its SQL is ever touched:

```
gcloud sql instances patch lyftrr-staging-pg --activation-policy=ALWAYS   # wake
gcloud sql instances patch lyftrr-staging-pg --activation-policy=NEVER    # sleep after testing
```

⛔ **Never target-destroy staging Redis.** Its secret version is a Terraform dependency of the staging services, which cascade into the **shared** URL map, HTTPS proxy and forwarding rule — destroying it took the production front-door down for 8 minutes on 26 Aug 2026. Prod Redis destroy/recreate is safe; staging's is not.

**Deploying**

- Production: merge `develop` → `main` on GitHub. That is the whole procedure.
- Staging: GitHub → Actions → *Deploy staging* → Run workflow (branch `develop`). Wake staging SQL first.
- Emergency image rollback: `gcloud run services update-traffic lyftrr-api --to-revisions=<previous>=100`.

## 8. Secrets & credentials

All live values are in **GCP Secret Manager** (project `lyftrr-492808`) — nothing secret is in Git, CI variables hold only non-secret config. Services reference secrets at `:latest`, so rotation = add a new version + redeploy the service.

| Secret | Used by |
|---|---|
| `lyftrr-database-url`, `lyftrr-redis-url` | api, worker, jobs (Terraform-composed) |
| `clerk-secret-key`, `clerk-webhook-secret` | api, worker |
| `razorpay-key-secret`, `razorpay-webhook-secret`, `razorpayx-webhook-secret` | api (+worker for key) — **live values** |
| `postmark-server-token` | api, worker |
| `langfuse-secret-key` | ai |
| `ai-internal-api-key` | api ↔ ai |
| `lyftrr-fcm-sa`, `lyftrr-apns-key` | push notifications (file mounts) |
| `owner-default-password` | migrate job (owner bootstrap) |
| `cf-origin-cert`, `cf-origin-key` | safekeeping of the load-balancer origin certificate |

Staging has its own parallel `-staging` secrets (test-tier values; Postmark deliberately absent so staging never sends email). **Never reuse a dev/test webhook secret in production.**

## 9. Monitoring & troubleshooting

Six alert policies (email): API uptime failing, API 5xx burst, SQL disk >85%, SQL memory >90%, Redis memory >80%, background job failures. The uptime + 5xx pair is disabled during planned sleeps and re-enabled on wake.

| Symptom | First check |
|---|---|
| Site down, Cloudflare 52x error | Is prod asleep? (SQL stopped / services min-0). Wake it. |
| 403 on everything | Coming from a non-Cloudflare path — check DNS is orange-clouded; Cloud Armor rejects direct hits by design |
| Deploy failed at migration step | Job logs: `gcloud run jobs executions list --job=lyftrr-migrate` — fix migration, redeploy; services were not touched |
| Payments failing | Razorpay dashboard (domain verified? plans exist with `notes.slug`? webhooks registered?) then api logs |
| AI features return errors | `lyftrr-ai` logs; confirm `LLM_CHAT_PROVIDER=vertex` is set (unset silently falls back to a mock) |
| A worker queue is stuck | worker logs; check Redis memory alert; BullMQ queues live in db0 with `bull:` prefix |

Logs: Console → Cloud Run → service → Logs (or `gcloud logging read`). AI tracing: Langfuse (us.cloud.langfuse.com), environment tag `production`.

## 10. Access model

| Person/robot | Access |
|---|---|
| GitHub Actions deployer | `sa-lyftrr-deployer` via WIF — deploy + secrets read, nothing interactive |
| Each Cloud Run service | Its own service account with only the secrets it consumes |
| Admins (Ameen) | Project owner/editor |
| Purush | `roles/editor` + Cloud SQL admin (DB user `purush_admin` via Cloud SQL Studio) |
| Utkarsh | `roles/cloudsql.editor` (dev DB IP allowlisting) |
| Billing | Billing-account level (separate from project IAM) |

Grant pattern for new engineers: start with `roles/viewer`, add the specific role the task needs (`cloudsql.editor`, `run.viewer`, …). Avoid handing out `editor` broadly.

## 11. Costs (indicative, INR)

| State | Burn |
|---|---|
| Prod awake (normal) | ~₹700–1,000/day |
| Prod asleep (night/weekend) | ~₹165–300/day (NAT + LB + disks + Redis) |
| Staging asleep (default) | ~₹80–100/day (Redis + disk) |
| Staging awake (test window) | ~₹150–200/day |

Budget alert at ₹26,500/month (80% and 100% thresholds). All figures are estimates; the console's Billing → Reports is authoritative.

## 12. Document map

| Document | What is in it |
|---|---|
| **This manual** | Mental model — what exists, how it fits, where to look |
| Infrastructure Handover PDF | Inventories: every resource, credential location, known issues with owners |
| Operations Manual PDF | Copy-paste command runbooks for every routine task |
| `docs/production-architecture-gcp.md` | Original architecture decision record (v1.2, approved) |
| `docs/prod-secrets-runbook.md` | Credential map, cutover order, env-gate cheat sheet |
| `infra/terraform/*.tf` | The infrastructure itself — always the ground truth |
