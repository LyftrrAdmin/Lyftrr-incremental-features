# Production Migration — Progress Tracker

> Living document. Updated as work lands on `plan_for_prod`.
> Plan: [production-architecture-gcp.md](./production-architecture-gcp.md) · As-built: [current-architecture-asbuilt.md](./current-architecture-asbuilt.md) · Task IDs reference the Go-Live Tracker.

## Status legend
✅ done · 🔨 in progress · ⬜ not started · ⏳ blocked on external

## Phase A — Pre-approval skeleton (free, no resources created)

| # | Item | Tracker ref | Status | Notes |
|---|------|-------------|--------|-------|
| A1 | `WORKERS_ENABLED` env gate (API can run without in-process workers) | INF-03 prereq | ✅ | default `true` → dev behavior unchanged |
| A2 | `worker-main.ts` dedicated worker entrypoint (health listener + graceful shutdown) | INF-03, INF-04 | ✅ | same backend image, second CMD |
| A3 | Migration split: `migrate.ts` + `RUN_MIGRATIONS_ON_BOOT` gate | MIG-22 prereq | ✅ | default `true` → dev behavior unchanged |
| A4 | Cleanup-job entrypoint `jobs/plan-selections-cleanup.ts` + `SCHEDULE_CLEANUP_ON_BOOT` gate | MIG-23 prereq | ✅ | Cloud Scheduler will run it in prod |
| A5 | `trust proxy` + Redis-backed rate limiting keyed on `req.ip` | INF-06 | ✅ | replaces in-memory limiter + spoofable header |
| A6 | AI Dockerfile honors `$PORT` | MIG-02 prereq | ✅ | |
| A7 | Terraform skeleton `infra/terraform/` (NOT applied) | MIG-20, MIG-21, MIG-24, MIG-25 | ✅ | `terraform apply` waits for approval |
| A8 | `deploy-prod.yml` draft (fires only on `main`; inert until first merge) | INF-01 | ✅ | |
| A9 | Secrets inventory + cutover runbook | MIG-09 prereq | ✅ | see [prod-secrets-runbook.md](./prod-secrets-runbook.md) |
| A10 | SN-08 auth-middleware branch merged | SN-08 | ⬜ | owned by backend team — hard prod blocker |

## Phase B — Needs approval / external lead time

| # | Item | Tracker ref | Status |
|---|------|-------------|--------|
| B1 | Manager approval of architecture + budget (₹19,500–26,500/mo GCP) | — | ⏳ pending |
| B2 | RazorpayX live activation (longest lead — start day 1 after nod) | MIG-19 | ⏳ |
| B3 | Razorpay live KYC + live keys + plans re-created | MIG-08 | ⏳ |
| B4 | Clerk production instance (email OTP ON, JWT template, domains) | SN-03, MIG-16 | ⏳ |
| B5 | OAuth apps: Google, Apple, LinkedIn (+ Marketing API approval) | SN-04, MIG-12 | ⏳ |
| B6 | Postmark production server + SPF/DKIM verify | MIG-07 | ⏳ |
| B7 | 100ms production app/template | — | ⏳ |
| B8 | Cloudflare Pro upgrade | MIG-06 | ⏳ |

## Phase C — Post-approval execution (order matters)

| # | Item | Depends on | Status |
|---|------|-----------|--------|
| C1 | `terraform apply` (VPC, Cloud SQL, Redis, registry, SAs, WIF, secrets containers) | B1 | ⬜ |
| C2 | Populate secret values in Secret Manager | C1 + B2–B7 keys | ⬜ |
| C3 | Merge `plan_for_prod` → `develop`; observe on Hostinger ≥2 days | A1–A9 | ⬜ |
| C4 | First `develop` → `main` merge → prod pipeline builds + deploys | C1, C3 | ⬜ |
| C5 | Migration jobs run against empty prod DB + seeds (clean start per DAT-04) | C4 | ⬜ |
| C6 | Load balancer + certs + `app./api.lyftrr.ai` DNS (low TTL) | C4 | ⬜ |
| C7 | Smoke tests: health, SSE >5min, test booking→payment→escrow, video join | C6 | ⬜ |
| C8 | Webhook URLs updated in Clerk/Razorpay/RazorpayX/100ms/LinkedIn dashboards | C6 | ⬜ |
| C9 | Monitoring: uptime checks, alerts, billing budget | C4 | ⬜ |
| C10 | Go-live + 48h watch; VPS stays as dev/staging | C7–C9 | ⬜ |

## Decisions log

| Date | Decision |
|------|----------|
| 2026-07-21 | Cloud Run + lean budget + asia-south1 + Terraform IaC |
| 2026-07-27 | Tracker reconciliation: new prod Cloud SQL (not in-place upgrade), Enterprise not Plus, ADC not key files, Google LB added (MIG-24), 7 new tracker rows MIG-19–25 |
| 2026-07-27 | All costs quoted in INR (≈₹88/USD); two-branch CI/CD confirmed (develop→Hostinger, main→GCP) |
| 2026-07-28 | Clean prod DB start (DAT-04) — seeds only, no dump/restore |
| 2026-07-28 | Pre-approval skeleton work started on `plan_for_prod` |
