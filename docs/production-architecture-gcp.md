# Lyftrr Production Architecture on GCP

> **Status:** **APPROVED 2026-07-30** (v1.2) — vendor paid tiers deferred to post-launch: prod goes live on free/test-tier vendor keys, payments in Razorpay test mode until the vendor wave (Jira epic 7) completes
> **GCP project:** `lyftrr-492808` · **Region:** `asia-south1` (Mumbai) · **Compute:** Cloud Run
> **Budget posture:** lean startup — est. **₹19,500–26,500/mo** excluding Vertex AI inference usage (all INR figures at ≈ ₹88/USD)
> A manager-friendly PDF version of this document lives at [`docs/Lyftrr-Production-Architecture-GCP.pdf`](./Lyftrr-Production-Architecture-GCP.pdf).

## Context

Dev currently runs on a single VPS via docker-compose (Caddy + Cloudflare, deployed over SSH from GitHub Actions on `develop`). GCP is already the provider for Cloud SQL (dev), Vertex AI, and GCS. Production moves fully to GCP: the three existing Docker images (Next.js frontend, Express backend, FastAPI AI service) deploy to Cloud Run, with managed Postgres/Redis and a hardened network/secrets posture. The `develop` → VPS pipeline is unchanged and remains the staging environment.

## Architecture overview

```mermaid
flowchart TB
    subgraph PUBLIC["Public entry"]
        U[Users] --> CF[Cloudflare DNS → Global HTTPS LB<br/>Google-managed certs, stable IP]
        WH[Webhooks: Clerk · Razorpay/X · 100ms] --> CF
    end

    subgraph CR["Cloud Run — asia-south1"]
        FE[lyftrr-frontend<br/>Next.js · public]
        API[lyftrr-api<br/>Express · public · SSE · webhooks]
        WRK[lyftrr-worker<br/>BullMQ · internal · always-on]
        AI[lyftrr-ai<br/>FastAPI · internal-only]
        CEL[lyftrr-ai-celery<br/>Celery · internal · always-on]
        JOBS[Cloud Run Jobs<br/>migrations · nightly cleanup ← Cloud Scheduler]
    end

    CF --> FE
    CF --> API
    API --> AI

    subgraph VPC["Private VPC (no public IPs)"]
        SQL[(Cloud SQL<br/>Postgres 16 + pgvector)]
        RED[(Memorystore Redis 1GB)]
    end

    subgraph GCPM["Managed GCP"]
        VER[Vertex AI Gemini]
        GCS[Cloud Storage uploads]
        SM[Secret Manager · Logging]
    end

    subgraph SAAS["Third-party SaaS (outside GCP)"]
        CLK[Clerk Pro<br/>auth · email/SMS OTP]
        RZP[Razorpay + X<br/>payments · escrow · payouts]
        HMS[100ms<br/>video sessions]
        PM[Postmark<br/>transactional email]
        OA[OAuth apps<br/>Google · Apple · LinkedIn]
        LF[Langfuse Core<br/>LLM tracing, enabled]
    end

    API --> SQL & RED
    WRK --> SQL & RED
    AI --> SQL & RED & VER
    CEL --> RED
    API --> GCS & VER
    API -.REST + signed webhooks.-> CLK & RZP & HMS & PM & OA
    AI -.tracing.-> LF
```

CI/CD (two branches): `develop` → existing pipeline → Hostinger VPS (dev/staging, unchanged) · `main` → build images → Artifact Registry → run migration jobs → deploy to Cloud Run (production), authenticated via Workload Identity Federation (no stored keys). Promotion = merge `develop` → `main`.

## Production service map

All images in Artifact Registry `asia-south1-docker.pkg.dev/lyftrr-492808/lyftrr/{frontend,backend,ai}`.

| GCP Service | Purpose | Config |
|---|---|---|
| Cloud Run `lyftrr-frontend` | Next.js app → `app.lyftrr.ai` | 1 CPU / 512Mi, min 1 / max 3, request-billed |
| Cloud Run `lyftrr-api` | Express API → `api.lyftrr.ai` (webhooks, SSE, bull-board) | 1 CPU / 1Gi, min 1 / max 5, `--timeout=3600` (SSE) |
| Cloud Run `lyftrr-worker` | BullMQ workers (trajectory, escrow-release), same backend image, new `worker-main.js` entrypoint | 1 CPU / 512Mi, min=max=1, **instance-based billing (CPU always on)**, internal ingress |
| Cloud Run `lyftrr-ai` | FastAPI AI service | 1 CPU / 2Gi, min 0 / max 3, **ingress=internal** (backend reaches it via VPC; no public `ai.lyftrr.ai`) |
| Cloud Run `lyftrr-ai-celery` | Celery RAG worker, same AI image | 1 CPU / 1Gi, min=max=1, instance-based billing, internal |
| Cloud Run Jobs `lyftrr-migrate`, `lyftrr-ai-migrate` | Drizzle + SQL migrations, run from CI **before** deploys (no more boot-time migrations) | backend / AI images |
| Cloud Run Job `lyftrr-plan-selections-cleanup` + **Cloud Scheduler** `0 2 * * *` UTC | replaces the in-process setTimeout nightly cron | backend image |
| **Cloud SQL** `lyftrr-prod-pg` | Postgres 16 + pgvector, zonal, db-custom-1-3840, 20GB SSD, **private IP only** (new instance — don't reuse the public-IP dev one) | `DATABASE_URL=postgresql://lyftrr_app:…@10.x.x.x:5432/lyftrr` — works with existing `pg.Pool`, no code change |
| **Memorystore Redis** `lyftrr-redis` | Basic 1GB, AUTH on, **TLS off** (code's redis parser drops TLS), shared by BullMQ (`bull:` prefix, db 0) + Celery (kombu keys, db 0/1) — verified no key collision | private network only |
| **VPC + Direct VPC egress** | Private path to Cloud SQL/Redis from api/worker/ai/celery. Direct VPC egress, **not** a Serverless VPC connector (saves ~$15+/mo, GA, lower latency) | `lyftrr-vpc` + Private Service Access peering |
| **Global External HTTPS LB** | Serverless NEGs for `app.` and `api.lyftrr.ai`, Google-managed certs, stable IP for webhooks. Backend-service timeout 3600s for SSE. Caddy retired; Cloudflare stays as DNS (proxied Full-strict OK) | ~₹1,600–2,600/mo, the one non-lean line item |
| **Secret Manager** | Clerk, Razorpay/X, 100ms, LinkedIn, internal API key, DB/Redis URLs, bull-board password → `--set-secrets`. Drop `GOOGLE_APPLICATION_CREDENTIALS` — ADC via attached SA | per-service SAs, least privilege |
| **Artifact Registry, Cloud Logging/Monitoring, Error Reporting** | Pino JSON parses natively; uptime checks on `/health`; alerts: 5xx ratio, SQL/Redis memory, `trajectory.job.failed` | |

**Unchanged:** Clerk, Razorpay, 100ms, GCS uploads bucket, Vertex AI (us-central1), the `develop` → VPS pipeline (stays as staging).

## Infrastructure as Code — Terraform

Foundational infra is provisioned with **Terraform** in a new `infra/terraform/` directory (state in a GCS bucket, `prod` workspace):

- VPC + subnet + Private Service Access peering, Cloud SQL, Memorystore, Artifact Registry, GCS IAM, service accounts + role bindings, Workload Identity Federation pool/provider, Secret Manager secret containers (values set out-of-band, never in code/state), load balancer + NEGs + managed certs, Cloud Scheduler.
- Cloud Run services defined in Terraform with `lifecycle { ignore_changes = [template[0].containers[0].image] }` so CI-driven image deploys don't fight Terraform.
- Per-deploy actions (image build/push, `gcloud run deploy`, migration job execution) stay in GitHub Actions — Terraform is not run on app deploys.

Division of labor: **Terraform = what exists** (run occasionally, via PR review), **GitHub Actions = what version is running** (runs on every merge to `main`).

## CI/CD

Two branches, two environments:

- **`develop` → Hostinger VPS (dev/staging)** — the existing `deploy-develop.yml` pipeline stays exactly as it is today (SSH + docker compose).
- **`main` → GCP Cloud Run (production)** — new `.github/workflows/deploy-prod.yml`: Workload Identity Federation (no SA keys) → Nx build/lint → docker build affected apps → push `:$GITHUB_SHA` → execute migrate jobs `--wait` → `gcloud run deploy`. `NEXT_PUBLIC_*` prod values passed as build args.

Promotion to production = merge `develop` → `main`.

## Required code changes (pre-req, small — ~2–3 days)

1. `WORKERS_ENABLED` env gate in `apps/backend/src/index.ts` — workers currently start unconditionally.
2. New `apps/backend/src/worker-main.ts` — starts BullMQ workers + minimal `/health` HTTP listener on `PORT`, graceful `worker.close()` on SIGTERM; second CMD path in backend Dockerfile.
3. Migration split — new `apps/backend/src/migrate.ts` (migrate + ensureAuditTrigger); gate boot migration behind `RUN_MIGRATIONS_ON_BOOT=false`. AI already supports `SKIP_DB_MIGRATIONS=1` — no code change.
4. Cleanup-job entrypoint `apps/backend/src/jobs/plan-selections-cleanup.ts` (calls the already-exported `runPlanSelectionsCleanup`); remove `schedulePlanSelectionsCleanup()` from index.ts.
5. `app.set('trust proxy', 1)` + rekey `apps/backend/src/middleware/rate-limit.ts` on `req.ip` and swap `RateLimiterMemory` → `RateLimiterRedis` (per-instance limits break under autoscaling; raw `x-forwarded-for` is spoofable behind the LB).
6. AI Dockerfile: uvicorn port hardcoded 8000 → set Cloud Run `--port=8000` (zero-code option) or honor `$PORT`.

## Cutover sequence (VPS → Cloud Run)

1. Provision with Terraform: VPC + PSA, Cloud SQL prod, Memorystore, Artifact Registry, secrets, SAs, WIF.
2. Land code changes; build/push images; run migrate jobs; seed catalogs.
3. Deploy all services + jobs; smoke-test on `*.run.app` URLs.
4. Stand up LB + Google-managed certs for `app.`/`api.lyftrr.ai`.
5. Clean production data start (go-live tracker DAT-04 — nothing carries over from dev): run migration jobs, then load seeds (plans, skills catalog, role taxonomy, embedded trajectory knowledge base). No dump/restore, no maintenance window.
6. DNS cutover in Cloudflare (low TTL); `dev-*` stays on VPS.
7. Immediately update webhook URLs: Clerk, Razorpay, RazorpayX, 100ms dashboards → `https://api.lyftrr.ai/api/webhooks/…`; LinkedIn redirect URI; Clerk allowed origins.
8. Watch webhooks/SSE 48h; keep VPS as DNS-revert rollback for a week, then decommission its production role.

## Estimated monthly cost (lean)

≈ **₹19,500–26,500/mo** excluding Vertex AI usage (all INR at ≈ ₹88/USD; vendors bill in USD): Cloud SQL ~₹5,300, Redis ~₹3,300, LB ~₹2,200, the two always-on workers ~₹8,000 (biggest lever — worker can drop to 0.5 vCPU), API/frontend/AI ~₹2,200–4,000, misc ~₹900.

Upgrading later to HA Postgres + a second Redis instance adds roughly ₹22,000–40,000/mo — deferred until traffic justifies it.

### How cost scales with traffic

~₹18,500–23,000/mo is a fixed baseline (DB, Redis, always-on workers, LB); the rest scales with usage:

| | Launch | Growth | Scale |
|---|---|---|---|
| Monthly active users | ~500 | ~5,000 | ~25,000 |
| Page views / API requests per month | ~100K | ~1.5M | ~10M |
| Coaching sessions booked/mo | ~100 | ~1,000 | ~5,000 |
| AI trajectory generations/mo | ~300 | ~3,000 | ~15,000 |
| Extra Cloud Run compute | ₹450–1,300 | ₹3,500–7,000 | ₹13,000–26,500 |
| DB / Redis upsizing | included | included | +₹13,500–19,500 (HA DB, 2nd Redis) |
| Egress + LB data | ~₹450 | ₹1,300–2,600 | ₹5,300–10,500 |
| Vertex AI (Gemini) usage* | ₹900–2,200 | ₹8,800–22,000 | ₹44,000–1,05,000 |
| **Total GCP / month** | **≈ ₹20,000–26,500** | **≈ ₹35,000–53,000** | **≈ ₹97,000–1,67,000** |

\* Main variable and least certain (order of ₹3–7 per trajectory generation) — measure real per-generation cost on dev before quoting firm numbers.

### Third-party services (separate from GCP, usage-billed)

| Vendor | Launch | Growth | Notes |
|---|---|---|---|
| Clerk Pro | ~₹1,750–2,200/mo | + per-MAU beyond 10K; SMS OTP ~₹9/SMS | SMS OTP pending client confirmation |
| 100ms | ~₹1,000–3,000 | ~₹8,800–35,000 | Per participant-minute; transcription ~₹0.35/min + AI summary ~₹0.31/min extra (not in original scope) |
| Razorpay | ~2% of payment volume | same | Cost of revenue, not infra |
| RazorpayX | small per-payout fee | same | — |
| Postmark | ~₹1,300/mo | scales with volume | Transactional email, 10K/mo tier; SPF/DKIM configured |
| Cloudflare Pro | ~₹1,750/mo | same | Custom WAF rules for production |
| Langfuse Core | ~₹2,550/mo | usage-tiered | Enabled for prod AI tracing |

Fixed third-party baseline ≈ ₹7,500–8,400/mo (Clerk Pro, Postmark, Cloudflare Pro, Langfuse Core) on top of GCP totals, plus usage-based video/payment/SMS fees. **Deferred at go-live (approval decision 2026-07-30):** all vendors start on free/test tiers at ₹0/mo — payments stay in test mode until Razorpay/RazorpayX go live post-launch.

### End-to-end monthly bill (everything combined)

| Bucket | Go-live (vendors deferred, ~500 MAU) | After vendor wave (~500 MAU) | Growth (~5K MAU) |
|---|---|---|---|
| GCP fixed baseline (DB, Redis, workers, LB) | ₹18,500–23,000 | ₹18,500–23,000 | ₹18,500–23,000 |
| GCP usage (extra compute, egress, Vertex AI) | ₹1,500–3,500 | ₹1,500–3,500 | ₹16,500–30,000 |
| Third-party fixed (Clerk, Postmark, Cloudflare, Langfuse) | ₹0 (free/test) | ₹7,500–8,400 | ₹7,500–8,400+ |
| Third-party usage (100ms video) | ₹0 (free tier) | ₹1,000–3,000 | ₹8,800–35,000 |
| Payment processing | ₹0 (test mode) | ~2% of volume | ~2% of volume |
| **All-in total / month** | **≈ ₹20,000–26,500** | **≈ ₹28,500–38,000** + 2% | **≈ ₹51,000–96,000** + 2% |

**Budgeting one-liner:** at go-live the entire bill is GCP-only ≈ ₹20,000–26,500/mo (vendors on free tiers, payments test-mode); turning on live vendors adds ≈ ₹8,500–11,500/mo fixed + ~2% payment fee → ≈ ₹28,500–38,000/mo full production; ≈ ₹51,000–96,000/mo around 5K MAU, with AI usage and video minutes as the main variables (both track revenue). Guardrails: budget alerts at 80%/100%, max-instance caps everywhere.

## Risks & mitigations

| Risk | Mitigation |
|---|---|
| Zonal (non-HA) database — zone outage causes downtime | Accepted for lean phase; automated backups + PITR; HA is a one-flag upgrade later |
| Redis Basic has no persistence — in-flight queue jobs lost on failure | Jobs re-derivable from DB state; document a re-enqueue runbook |
| SSE streams capped at 60 min by Cloud Run | Frontend auto-reconnects; job state lives in Redis so streams resume |
| Webhook misconfiguration during cutover | Scripted checklist right after DNS cutover; verified in test mode first |
| Cost overrun | GCP Billing budget alerts at 80%/100%; max-instance caps on every service |

## Verification (post-deploy smoke tests)

- `/health` on api + AI via `run.app`; frontend loads; trajectory generation end-to-end (SSE stream survives >5 min).
- Book/pay a test session (Razorpay test mode) and confirm webhook delivery in Cloud Logging; escrow-release job processes in `lyftrr-worker` logs; bull-board reachable behind basic auth.
- Cloud Scheduler manual-trigger the cleanup job once and check logs.
- Confirm `SELECT 1` works on Memorystore (Celery result db) before wiring env.
