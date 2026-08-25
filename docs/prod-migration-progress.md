# Production Migration — Progress Tracker

> Living document. Updated as work lands on `plan_for_prod`.
> Plan: [production-architecture-gcp.md](./production-architecture-gcp.md) · As-built: [current-architecture-asbuilt.md](./current-architecture-asbuilt.md) · Task IDs reference the Go-Live Tracker.
> Jira breakdown (2026-07-31): `Lyftrr-Prod-GoLive-Jira-Tasks.csv` — 7 epics / 38 tasks PRD-01..38; C-phase rows below map to PRD IDs (C1→PRD-07/08, C2→PRD-10, C3→PRD-01/02/12, C4→PRD-14, C5→PRD-15, C6→PRD-18, C7→PRD-19..22, C8→PRD-23, C9→PRD-24, C10→PRD-26).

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

> **2026-07-30: B1 APPROVED.** Vendor paid upgrades (B2–B8) are **deferred by decision** — prod launches
> on existing test/free-tier keys first (payments stay test-mode; no real transactions until vendors go live).
> B2–B8 become a post-launch wave; RazorpayX (B2) should still be the first application filed when that wave starts.

| # | Item | Tracker ref | Status |
|---|------|-------------|--------|
| B1 | Manager approval of architecture + budget (₹19,500–26,500/mo GCP) | — | ✅ 2026-07-30 |
| B2 | RazorpayX live activation (longest lead — file first when vendor wave starts) | MIG-19 | ⏸ deferred |
| B3 | Razorpay live KYC + live keys + plans re-created | MIG-08 | ⏸ deferred |
| B4 | Clerk production instance (email OTP ON, JWT template, domains) | SN-03, MIG-16 | 🔨 2026-08-12: instance LIVE (lyftrr.com, DNS verified, Google+LinkedIn SSO connected, live keys deployed to prod) — pending: webhook secret, email-OTP check, JWT template, Apple |
| B5 | OAuth apps: Google, Apple, LinkedIn (+ Marketing API approval) | SN-04, MIG-12 | ⏸ deferred |
| B6 | Postmark production server + SPF/DKIM verify | MIG-07 | ⏸ deferred |
| B7 | 100ms production app/template | — | ⏸ deferred |
| B8 | Cloudflare Pro upgrade (free plan keeps working meanwhile) | MIG-06 | ⏸ deferred |

## Phase C — Post-approval execution (order matters)

| # | Item | Depends on | Status |
|---|------|-----------|--------|
| C0 | gcloud auth + billing verified; state bucket `lyftrr-terraform-state` created; `terraform init`+`validate` green; prod GCS buckets added to TF (2026-08-04, PRD-04/05) | B1 ✅ | ✅ |
| C1 | `terraform apply` — **DONE 2026-08-05**: all 106 resources live, plan converges to "No changes". LB IP `34.98.122.155`, SQL private `10.57.0.3`, Redis `10.57.37.211`. frontend/api/ai services READY on bootstrap image; worker/celery pending real image (expected until C4). Budget ₹26,500 w/ 80%/100% alerts. 12 secrets hold PLACEHOLDER versions → C2 | C0 | ✅ |
| C2 | Populate secret values in Secret Manager (test/free-tier keys for now; swap to live keys when B2–B8 land) | C1 | ⬜ |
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
| 2026-07-30 | **Architecture + budget APPROVED.** Phase C unlocked. Vendor paid tiers deferred: prod goes up on test/free-tier keys first (no real payments until Razorpay/RazorpayX go live); vendor wave becomes post-launch |
| 2026-08-03 | develop merged into plan_for_prod (~70 sprint-5 commits). Prod re-alignment: 5 new workers gated + added to worker-main (7 total), lifter-match triggers into migrate.ts, GCS_PRIVATE_BUCKET IAM+signBlob in TF, 2 new rate-limit categories carried to Redis limiter. Tests 8/8 |
| 2026-08-04 | Execution started: gcloud auth (ADC) + billing verified on lyftrr-492808; state bucket created; TF owns prod uploads/private buckets; init+validate green. NEXT: terraform plan review → apply only on explicit user go |
| 2026-08-24 | **🐛 Critical fix — prod AI was answering from a MOCK LLM provider since day 1:** a live trajectory trace (Langfuse, `environment=production` — prod tracing hereby CONFIRMED working) showed output "mock: provider not configured"; the AI provider factory defaults to mock when `LLM_CHAT_PROVIDER` is unset, and prod never set it. Fixed: `LLM_CHAT_PROVIDER=vertex` on lyftrr-ai + lyftrr-ai-celery (celery also gained missing `GOOGLE_CLOUD_PROJECT`). Real-output re-test pending. Lesson: default-to-mock is dev-friendly but silently poisons prod — verify one REAL provider response as part of any AI-service cutover |
| 2026-08-24 | **Develop merged (31 commits) + full prod deploy `manual-6359249` + Postmark live:** new clerk-email-delivery worker gated into worker-main (returns Worker for drain); migrations **0058–0062** applied via both migrate jobs; all 5 services rolled (api 00037, worker 00035, frontend 00036 `manual-com-8`, ai 00016, celery 00029) + cleanup job bumped; health 200/200. **Postmark configured:** server token → Secret Manager `postmark-server-token` v2, worker SA read-granted via Terraform, `POSTMARK_FROM_EMAIL=notifications@lyftrr.com` + secret ref on api+worker. Sender-signature/DKIM verification in the Postmark dashboard + first email smoke still pending |
| 2026-08-24 | **Access:** Purushotham granted project `roles/editor` (full read/write on prod project, verified). His console showed "additional access needed" — wrong Google account signed in; resolution steps shared. Billing Reports access (him + operator) still requires the billing-account admin to grant `roles/billing.viewer` on account 01A429-50F801-9F7F6F — console steps handed over |
| 2026-08-20 | **Develop merged (6 commits: pulse check-ins + migration 0057, billing history APIs, logo rebrand, profile fields)** — deploy to prod pending next wake. **Langfuse subscription live:** dev tracing verified flowing (US region); prod enablement waits on a separate "Lyftrr-Prod" Langfuse project + keys (5-min config, no rebuild). Langfuse MCP connected to the operator's Claude Code for trace-query debugging |
| 2026-08-20 | **PROD AWAKE + FULL DEPLOY manual-0eeed8b + LANGFUSE PROD TRACING LIVE:** wake terraform apply clean (Redis 10.57.5.219, SQL ALWAYS, 4× min-1, 2 alerts on); backend/ai images `manual-0eeed8b` + frontend `manual-com-7` built & pushed; both migrate jobs OK (**backend ran migration 0057** — pulse check-ins); all 5 services deployed (api 00034, worker 00032, frontend 00033, ai 00013, celery 00027) + cleanup-job image bumped; lyftrr-ai got Langfuse env + `LANGFUSE_SECRET_KEY` secret ref + `CORS_ORIGINS` fixed to app.lyftrr.com in the same revision. Health 200/200 (api+app via LB); AI logs show `llm.tracing.langfuse_ready`. Remaining: trigger an AI flow and confirm a trace lands with `environment=production` in Langfuse UI |
| 2026-08-20 | **Langfuse prod config STAGED (decision changed: shared project + environment tag, not a separate Lyftrr-Prod project):** org-scoped admin API unavailable on Core tier, so prod reuses dev project "Lyftrr" with SDK-v3 `LANGFUSE_TRACING_ENVIRONMENT=production` for trace separation — zero code change (SDK ≥3.0 reads the env var natively; verified in `apps/AI/app/llm/tracing.py`). Fresh project API keys generated; sk loaded as `langfuse-secret-key` **v2**; IAM (ai SA accessor) verified in place from the 05-Aug apply. lyftrr-ai env-var apply deferred to next wake (night mode blocks new revisions) — exact command + verify steps added to `prod-secrets-runbook.md`, including stale `CORS_ORIGINS` fix (still prod-app.lyftrr.com) |
| 2026-08-18 | **Latest develop merged + full prod redeploy (manual-2fc6cfc):** 35 commits (QA fixes, trajectory latency fixes, auth redesign, riser step-2 fields, manual test-push endpoint) merged clean; all 5 services + both migrate jobs rolled; health green |
| 2026-08-18 | **Smoke finding — backend→AI calls were dead in prod since day 1:** AI service's Cloud Run IAM layer rejected every call (backend sends shared-key auth only, no ID tokens — works on VPS). Fixed infra-side: allow invocation on the AI service while keeping ingress internal-only + app-level AI_INTERNAL_API_KEY (commit ebe4695). Trajectory/baseline/pulse paths unblocked. Lesson: platform-level auth must match what the caller actually sends — added to cutover checklist |
| 2026-08-17 | **Clerk webhook fully live:** endpoint registered in Clerk dashboard (all user events) + signing secret loaded into Secret Manager (v2) — Clerk→backend user sync operational. Failed weekend deliveries will auto-retry. Pre-launch load-test plan finalised (k6: baseline 2 RPS, 50 RPS spike, 400 SSE, rate-limit verify, small AI burst) — awaiting backend-team test tokens & slot |
| 2026-08-14 | **Push notifications wired in prod:** FCM Admin SDK JSON + APNs signing key (from backend team, same files as dev) loaded into Secret Manager (`lyftrr-fcm-sa`, `lyftrr-apns-key`) and file-mounted on api+worker (`/secrets/fcm/`, `/secrets/apns/`) with path env vars; secrets managed in Terraform (imported + IAM grants). APNs team/bundle/environment values pending from backend team. google-services.json stays with mobile team (client config, not a backend secret) |
| 2026-08-14 | **Razorpay test-mode credentials live end-to-end:** key secret + both webhook secrets in Secret Manager, key ID + account number on api/worker env, frontend rebuilt with new checkout key (manual-com-5), CI/CD var updated. Dashboard webhook registration pending (must reuse the pre-loaded signing secret) |
| 2026-08-14 | **Prod DB access for backend team:** `roles/cloudsql.admin` + dedicated `purush_admin` DB user via **Cloud SQL Studio** (browser). Public-IP + Auth-Proxy option considered and REJECTED — instance stays private-IP-only. Also: `.env.prod` handover snapshot generated locally from Secret Manager (gitignored) |
| 2026-08-12 | **🌐 FINAL PROD DOMAINS LIVE: app.lyftrr.com + api.lyftrr.com** (prod- prefix dropped; old prod keeps root untouched — only new subdomain A-records added, proxy OFF). New managed cert `lyftrr-cert-2fd137` ACTIVE, LB host rules + uptime checks + alerts renamed, api env (FRONTEND_URL, LinkedIn redirect) updated, frontend rebuilt with new API URL. Both domains 200 OK. Gotcha logged: uptime-check replace 400s while an alert policy references it — detach policy first. First validation ran pre-DNS → FAILED_NOT_VISIBLE, auto-recovered ~75 min after records landed |
| 2026-08-12 | **🔐 CLERK PRODUCTION INSTANCE LIVE (B4 un-deferred by user):** primary domain lyftrr.com (DNS verified in Clerk), Google + LinkedIn SSO connected, live keys deployed end-to-end — sk_live → Secret Manager clerk-secret-key v4, pk_live → api/worker/frontend env + baked into frontend image (manual-com-3) + GitHub CI/CD vars. Pending: Clerk webhook endpoint + signing secret, email-OTP-ON check, JWT template, Apple sign-in |
| 2026-08-10 | **Access:** Purushotham.Putta@lyftrr.ai granted project Viewer (logs/services/monitoring, read-only); billing viewer awaits billing-account admin. Review-request message sent for PR #139 |
| 2026-08-10 | **PR #139 conflicts resolved — MERGEABLE/CLEAN.** Merged develop's sprint 6-7 (35 commits): 3 new workers gated + added to worker-main (10 total: +session-response-expiry, +notification-dispatch, +peer-match-cache), gamification/ifsc-lookup rate-limit categories into Redis LIMITS, new push-notification config (Postmark/APNs/FCM env vars — all optional, disabled until set; APNs/FCM need secret-file mounts when mobile push goes live), migrations through 0053. Tests 9/9. Commit history rewritten per user request: single-author (ameenlyftrr), no AI attribution |
| 2026-08-10 | **🎉 CI/CD PIPELINE PROVEN END-TO-END** (tested from plan_for_prod via temp workflow before any main merge): CI build/lint 2m20s → WIF keyless auth → 3 images → migrate-before-deploy → 5-service rollout → LB smoke, all green (run #2). One fix en route: smoke must probe the public LB hostname (api is ingress=LB-only by design). Temp workflow removed after verification. **Branch pushed to origin (PRD-01 half done — PR pending).** Prod healthy on pipeline-built images. Also today: capacity/scaling plan PDF for management (docs/Lyftrr-Capacity-Scaling-Plan.pdf); weekend Redis teardown reversed via terraform (v2 redis-url secret) |
| 2026-08-07 | **Afternoon session:** prod woken (full checklist — SQL, min-1, lyftrr-ai Vertex switch completed, alerts re-enabled, 200s). **Request-class log labels shipped** (client day-1 ask; nav/ai/chat/scheduling/webhook/payment/admin/health on every pino line; tests 9/9; commit 94663ac). **Event runbook written** (docs/event-runbook.md, commit 02cf93a). **Calculator upgraded per Harsha:** compute-requirements section — per-service GCP shapes, instance counts at load, vCPU/RAM totals, DB/Redis upgrade thresholds; PDF regenerated. Branch now 39 commits |
| 2026-08-07 | **Internal deadline set: ALL work complete by 14 Aug** (client handover 25 Aug). Day-wise plan agreed: 7th = vendor forms filed + branch push + SN-08 escalation + smoke; 8th = webhooks + payment/video smoke + PR merge; 9–10 = weekend soak; 11th = main merge + first CI/CD run + Vertex quota; 12th = full re-smoke + event runbook; 13th = buffer + handover package; 14th = Go/No-Go. Risks flagged: RazorpayX approval may land post-14 (filed-status acceptable in handover; payments deadline is 9 Sep); SN-08 external dependency |
| 2026-08-07 | **Sizing assessment + interactive calculator delivered** (manager request, based on client sizing v1.1): `Lyftrr-Sizing-Calculator.html` (presets M1–M9, capacity utilisation vs deployed config, ₹ cost model ±25%, event-day checker, usage instructions) + `docs/Lyftrr-Sizing-Assessment.pdf`. Verdict: base curve runs <5% utilisation through M9; only event spikes need runbook headroom |
| 2026-08-07 | **Vertex AI region switched to asia-south1 (client-approved, Santosh):** gemini-2.5-flash verified live in Mumbai (683ms test call). Runtime env updated on api/worker/ai-celery; lyftrr-ai applies at next wake (boot needs DB, prod in night mode). SN-01 quota to be filed in asia-south1 (~15 Aug). Dev stays us-central1 |
| 2026-08-06 | **Client sizing doc received (Santosh, v1.1)** — HARD DATES: launch 25 Aug 2026, payment rails ready 9 Sep, re-baseline end-Oct. Base M1 915 MAU → M9 3,830 MAU; steady 0.5–1.9 RPS; design peak = college events (300 signups/hr, 400 SSE, 50 RPS provisioned). Verdict: lean infra confirmed sufficient (client: "do not add steady-state capacity"). Actions: vendor apps now time-bound (RazorpayX file ASAP, Clerk prod before 25 Aug); Vertex quota ~15 Aug; event runbook launch week; request-class log labels (day-1 ask) |
| 2026-08-06 | **Monitoring live (PRD-24 ✅):** 2 uptime checks + 6 alert policies + email channel via Terraform (10 resources). deploy-prod.yml frontend build-args gap fixed (7/7 now). tfplan files gitignored. Prod woken from night mode for testing (wake ~3 min, verified 200s) |
| 2026-08-05 | **🎉 LIVE ON HTTPS:** cert ACTIVE (~25 min after DNS); `prod-api.lyftrr.com/health` = 200 ok; `prod-app.lyftrr.com` = 200 full Next.js page in ~1s. End-to-end path proven: Cloudflare DNS → Google LB → Cloud Run. NEXT: browser smoke (login, trajectory+SSE, test payment, video) → webhook registration → CI/CD enable |
| 2026-08-05 | **Domain decision: temp test hostnames `prod-app.lyftrr.com` + `prod-api.lyftrr.com`** (final prod will live on .com; old production owns lyftrr.com root; dev stays on .ai). Cert swapped (create_before_destroy + suffix), LB routing + api/worker/ai env + frontend rebuild (`manual-com-1`) all on .com. All 5 services READY. Waiting: user adds 2 A-records prod-app/prod-api → 34.98.122.155 (proxy OFF) in the lyftrr.com zone |
| 2026-08-05 | **FULL APP DEPLOYED TO PROD — all 5 services READY on real images** (manual pre-CI/CD deploy per decision). Migrations both ran (backend "up to date"; AI tables+taxonomy seeded). Secrets 8/14 real test-tier (webhooks/postmark/langfuse deliberately pending). Fixes: BOM-free secret loading; CRLF entrypoint (.gitattributes + sed); frontend SA clerk access; celery http.server liveness shim; TF ignores container env (deploy-owned). Worker logs show all 7 BullMQ workers + graceful drain. Pending: user adds DNS app/api → 34.98.122.155 (grey cloud) → then LB smoke + webhook registration |
| 2026-08-05 | **terraform apply COMPLETE (106/106, C1 ✅).** Fixes en route: +3 IAM roles to ameen (SA admin, WIF pool admin, servicenetworking admin); SQL create timed out in TF but succeeded → imported; 12 placeholder secret versions (Cloud Run refuses revisions on empty secrets); worker SA needs clerk-secret-key (jobs); serverless-NEG backend rejects timeout_sec (SSE relies on Cloud Run 3600s); scaling normalization ignored. Budget ₹26,500 (80%/100%). Dev untouched throughout |
