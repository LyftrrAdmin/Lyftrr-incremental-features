# CLAUDE.md — Lyftrr platform & infrastructure context

This file gives Claude Code (and any engineer) the operating context for this repository: what runs where,
how changes reach each environment, the rules that keep production safe, and the lessons already paid for.
It contains **no credentials** — only where they live. Read it before touching infrastructure.

Companion documents (all under `docs/`): `Lyftrr-Infrastructure-KT-Manual.md` (how to operate — task recipes),
`Lyftrr-Infrastructure-Handover.md` (what exists, where every credential lives), `terraform-modularization-plan.md`
(Terraform layout + method), `prod-secrets-runbook.md` (which secret feeds which service, manual deploy pattern),
`event-runbook.md` (traffic events), `current-architecture-asbuilt.md` (diagrams), `prod-migration-progress.md`
(decision log), `Lyftrr-System-Architecture-Arc42.md` (arc42 architecture), `Lyftrr-Security-Documentation.md`,
`Lyftrr-Monitoring-and-Disaster-Recovery.md`. `infra/terraform/CLAUDE.md` adds Terraform-specific rules.

## How to work in this repo (for Claude)
- **Verify before you assert.** Read the code, the live config (`gcloud … describe`), or the logs. Do not answer
  infrastructure questions from memory; state what you checked.
- **Read-only first.** Inspect, then propose. For production, staging-shared resources (load balancer, network),
  DNS, IAM, or anything outward-facing, state the exact change and wait for a go.
- **Never print a secret value.** Secret Manager values, `.env` contents on servers, tokens in logs — redact.
  Pipe secrets (`printf '%s' … | gcloud secrets versions add … --data-file=-`), never paste them.
- **Report outcomes faithfully** — failed command output verbatim, skipped steps named. "Done and verified" only
  after a real check (`plan` = No changes, `curl` = 200, a trace in Langfuse).
- Staging before production for anything new. Production changes in business hours with a health check after.
- Costs in **INR** in every document (≈₹88/USD). Documents, commit messages and messages to the team in **English**.
- Small commits, one task each, conventional-commit style. Docs are `docs/*.md` (PDFs are regenerated locally,
  gitignored). Backend env vars must be added to the Zod schema in `apps/backend/src/config.ts`; AI env vars must be
  **declared on the pydantic `Settings` class** in `apps/AI/app/config.py` (see Lessons).

## Repository shape
Nx monorepo: `apps/frontend` (Next.js), `apps/backend` (Express + Drizzle + BullMQ; same image runs the API and,
via `dist/worker-main.js`, the background workers), `apps/AI` (FastAPI + Celery; Vertex AI Gemini + pgvector RAG),
`libs/*` (shared TS), `infra/terraform` (GCP), `infra/docker-compose.yml` (dev VPS), `.github/workflows` (CI/CD).

## Environments
| | Dev | Staging | Production |
|---|---|---|---|
| Platform | Hostinger VPS, Docker Compose (`/home/Lyftrr`, `infra/docker-compose.yml`, profiles `web` / `ai` / `ai-db` / `proxy`) | GCP Cloud Run, same project, **own** SQL/Redis/SAs/secrets | GCP Cloud Run |
| Branch → trigger | push `develop` → `deploy-develop.yml` (SSH, `scripts/deploy-on-server.sh`) | manual `deploy-staging.yml` from `develop` | push `main` → `deploy-prod.yml` (gated by repo var `PROD_DEPLOY_ENABLED`) |
| URLs | lyftrr.ai (Caddy) | staging.lyftrr.com · api-staging.lyftrr.com | app.lyftrr.com · api.lyftrr.com |
| Posture | always on | **asleep** by default (SQL stopped, services min 0); wake for a test window | on in business hours; **night mode** overnight |

**Release rule:** nothing reaches `main` that has not run on staging. `develop → staging → main`.
GCP: project `lyftrr-492808`, region `asia-south1`, shared global HTTPS LB `34.98.122.155`, Artifact Registry
`asia-south1-docker.pkg.dev/lyftrr-492808/lyftrr`, Terraform state `gs://lyftrr-terraform-state`. DNS on Cloudflare;
all four public hostnames are **proxied (orange cloud)** and the LB carries a Cloud Armor policy that admits only
Cloudflare edge IPs. Health: `GET https://api.lyftrr.com/health` → 200.

## Production inventory (names you will type)
Services `lyftrr-api` (public via LB, SSE timeout 3600s), `lyftrr-worker` (max 1), `lyftrr-frontend`, `lyftrr-ai`
(internal ingress + app-level key), `lyftrr-ai-celery` (**never above 1**). Jobs `lyftrr-migrate`, `lyftrr-ai-migrate`,
`lyftrr-plan-selections-cleanup` (Cloud Scheduler 02:00 UTC). Cloud SQL `lyftrr-prod-pg` (private IP only; **Cloud SQL
Studio is the only interactive access** — no public IP, no Auth Proxy, by decision). Redis `lyftrr-redis`.
Staging: the same names with `-staging` (SQL `lyftrr-staging-pg`, Redis `lyftrr-redis-staging`).

## Hard rules
1. **Never `terraform … -target`.** On 26-Aug-2026 a targeted staging Redis destroy cascaded through the shared load
   balancer and took production down ~8 min. Staging sleep = **stop its SQL only**; staging Redis stays up.
2. **Never `terraform apply` a plan you have not read.** Refactors must be moves-only (see `infra/terraform/CLAUDE.md`).
3. Production API env gates stay `WORKERS_ENABLED=false`, `RUN_MIGRATIONS_ON_BOOT=false`, `SCHEDULE_CLEANUP_ON_BOOT=false`
   (dev runs all three `true` on the same image). Migrations run **only** via the migrate jobs.
4. **Every AI runtime setting goes on both `lyftrr-ai` and `lyftrr-ai-celery`** (and their `-staging` twins). Setting
   one and forgetting the other has silently broken the AI path before.
5. AI model and Vertex location move together: `GEMINI_CHAT_MODEL=gemini-3.8-flash`, `GEMINI_FALLBACK_CHAT_MODEL=gemini-3.5-flash`,
   `GOOGLE_CLOUD_LOCATION=global` — 3.8 Flash is served **only** from the `global` endpoint (404 on asia-south1 / us-central1).
   `LLM_CHAT_PROVIDER=vertex` must be set explicitly (the factory silently falls back to a **mock** provider otherwise).
6. Credential values live only in Secret Manager (prod/staging) or the VPS `.env` files (dev). Never in git, docs, chat,
   Terraform or GitHub. Our own workloads use no service-account key files — CI deploys with keyless Workload Identity
   Federation. The one user-managed key in the project belongs to the RevenueCat integration's `revenuecat` service
   account (held in the RevenueCat dashboard; the account is in Terraform, the key never is).
7. Never scale `lyftrr-worker` or `lyftrr-ai-celery` above 1 instance.
8. Never full-flush Redis. Caches by prefix: `lyftrr:deriv:*` (milestone derivation, 30-day TTL), `lyftrr:actions:*`
   (action authoring), `lyftrr:bars:*` (questionnaire anchors — ~30s per skill to regenerate; keep), `lyftrr:ragjob:*`
   (job state; keep), `lyftrr:ground:*` (target-role web grounding, 7-day TTL — safe to delete: pure web content,
   losing it costs one round of Exa calls and nothing else). On dev: `SCAN` + `xargs -r` in the redis container,
   count first. On GCP Memorystore (private IP) use the `lyftrr-redis-purge` job:
   `gcloud run jobs execute lyftrr-redis-purge --wait` counts; add `--args="<patterns>" --update-env-vars=PURGE_CONFIRM=yes`
   to delete — it refuses `bars`/`ragjob`/wildcards. Deploy new code + enable its flags **before** purging, or the
   old code refills the cache.
9. A clean/empty database is brought up in **historical migration checkpoints** (Drizzle runs pending migrations in one
   transaction; Postgres refuses to use a new enum value in the same transaction — error `55P04`) and then seeded
   (`node dist/db/scripts/seed-skills.js` via a temporary migrate-job command override).
10. The dev VPS is the team's daily loop — change its pipeline only through a reviewed PR, and never leave stray files in
    `/home/Lyftrr` (an untracked file blocks the next `git pull --ff-only` deploy).

## What owns what (change the right thing)
| Layer | Owner | Change it with |
|---|---|---|
| Network, SQL, Redis, LB, service shape, instance min/max | Terraform (`infra/terraform`) | edit → `plan` → review → `apply` |
| Container images | deploy pipelines | push to `main` / `develop`, or manual promote for staging |
| Cloud Run **runtime env vars** | deploy-owned (Terraform ignores them) | `gcloud run services update <svc> --update-env-vars=K=V` — durable, no revert |
| Secret values | Secret Manager | `printf '%s' "<v>" \| gcloud secrets versions add <name> --data-file=-` then a new revision |
| Dev config | `apps/*/.env` on the VPS (gitignored) | edit, then `docker compose --profile ai up -d --force-recreate <svc>` |

## Everyday operations (details: KT Manual §6)
- Health: `curl -s -o /dev/null -w "%{http_code}" https://api.lyftrr.com/health`
- Rollback a service: `gcloud run services update-traffic <svc> --to-revisions <REV>=100` (does not undo migrations)
- Prod night mode: 4 services `--min-instances=0` (api, worker, frontend, ai-celery) + SQL `--activation-policy=NEVER` +
  silence alert policies `13205501559444423532` (uptime) and `11799955023564784190` (5xx). Wake = reverse, SQL first.
- Staging wake/sleep: `gcloud sql instances patch lyftrr-staging-pg --activation-policy=ALWAYS|NEVER`
- Migrations by hand: `gcloud run jobs execute lyftrr-migrate --wait` / `lyftrr-ai-migrate`
- Logs: Cloud Run → service → Logs; `gcloud logging read 'resource.labels.service_name="lyftrr-api" AND severity>=ERROR' --freshness 1h`
- AI traces: Langfuse (US region), project "Lyftrr", filter Environment = `production` / `default` (dev). Each
  `chat.complete` generation records the model that actually answered (primary or fallback).
- Dev VPS: `ssh root@88.222.241.77`; the repo pulls GitHub with a **repository deploy key** (SSH alias `github-lyftrr`),
  not any person's account. `bash scripts/deploy-on-server.sh` = what the pipeline runs.

## Lessons already paid for (read before repeating them)
- **Unset config ≠ error.** AI `Settings` uses `extra="ignore"`: a `.env` key that is not declared on the class is
  silently ignored and the feature runs on its default. This has bitten three times (mock LLM provider in prod; two
  feature flags dead in every environment). Declare every flag on `Settings`; verify with a real trace, not a log line.
- The backend aborts its call to the AI role-resolution endpoint at **20 s** — any AI-side synthesis timeout must stay below it.
- `lifecycle.ignore_changes = [scaling]` on Cloud Run covers the *service-level* block, not `template.scaling` — instance
  limits are real Terraform config and differ per environment.
- Redeploying `lyftrr-ai-staging` while staging SQL is asleep fails with a PORT timeout and empty logs. Wake SQL first.
- Cloud Run refuses a revision when a referenced secret has no version yet.
- Google-managed certs do not renew while DNS is proxied; the Cloudflare origin cert serves traffic. **Remove the managed
  certs before ~10 Nov 2026** (they must never win SNI selection while expired).
- `terraform plan` will show a "create" for something that already exists in GCP when it was made with gcloud and never
  imported — **import** it (an `import {}` block), don't apply the create (409).
- Milestone caches (`lyftrr:deriv:*`) return before new derivation code runs — after changing the derivation pipeline,
  deploy first, then purge that prefix; purging first lets old code repopulate stale entries.
- On the VPS, never bind-mount a single file into a directory that is itself mounted from the repo — Docker creates an
  empty host file at the mount point, and the next deploy's `git pull` refuses to overwrite it.
- Branch protection/PR flow: `plan_for_prod` (or a feature branch) → PR → `develop` → PR → `main`. A `main` merge is a
  production release carrying every commit and migration on `develop` — treat it as one.

## Quick reference
Alert policy IDs: uptime `13205501559444423532`, 5xx `11799955023564784190`. Budget alert ₹26,500/month (80 % / 100 %).
Indicative cost: prod ₹19,500–26,500/mo; staging ₹4,000–5,000/mo on-demand; night mode ≈ ₹165–235/day; AI usage-based
(≈ ₹1.3 per 1,000 trajectories on Gemini 3.8 Flash at 2026 pricing).
