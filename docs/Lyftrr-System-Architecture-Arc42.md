# Lyftrr Platform — System Architecture (arc42)

> **Version 1.0 · 22 September 2026 · Prepared for client handover**
> Structure follows the arc42 template (sections 1–12). Companion documents: `Lyftrr-Infrastructure-Handover.md`
> (what exists, where every credential lives), `Lyftrr-Infrastructure-KT-Manual.md` (how to operate),
> `Lyftrr-Security-Documentation.md`, `Lyftrr-Monitoring-and-Disaster-Recovery.md`,
> `current-architecture-asbuilt.md` (detailed sequence diagrams), `production-architecture-gcp.md` (approved design & budget).
> This document contains **no credentials** — only where they live.

---

## 1. Introduction and goals

**Lyftrr** is a career-coaching marketplace. **Risers** receive an AI-generated career trajectory (paths, milestones,
skills, activities) and book paid 1:1 video sessions with vetted **Lifters**; Lifters are paid out after an escrow
window. **Admins** manage plans, skills, verification and disputes. The platform is reached from the **web app** and a
**mobile app**.

### 1.1 Quality goals (in priority order)

| # | Quality goal | What it means here |
|---|---|---|
| 1 | Correctness of money flows | Every payment, escrow release and payout is idempotent, verified by signature, and auditable |
| 2 | Security & privacy | Managed identity (Clerk), private-network data stores, secrets only in Secret Manager, signed webhooks |
| 3 | Cost efficiency | Lean, usage-shaped infrastructure (₹19,500–26,500/month production budget), scale-to-zero where safe |
| 4 | Operability | Everything reproducible from code (Terraform, CI/CD), one-command rollback, documented runbooks |
| 5 | Responsiveness | Sub-second API responses for interactive routes; long AI work is asynchronous with live progress (SSE) |

### 1.2 Stakeholders

| Role | Interest |
|---|---|
| Product / business (client) | Feature delivery, cost, vendor relationships, launch dates |
| Backend, AI and mobile engineers | Clear component boundaries, local dev parity, safe release flow |
| Operations (infra owner + client leads) | Health, alerts, recovery, access control, cost controls |
| End users (Risers, Lifters) | Fast UI, reliable sessions and payouts, privacy of profile and career data |

---

## 2. Constraints

| Constraint | Consequence |
|---|---|
| Cloud provider **Google Cloud**, region **asia-south1 (Mumbai)**, project `lyftrr-492808` | All data at rest (Postgres, Redis, buckets, secrets) resides in Mumbai; Vertex AI Gemini is called on the `global` endpoint (see section 8.7 on residency) |
| Lean budget approved 30-Jul-2026: **₹19,500–26,500/month** (GCP) at launch | Zonal (non-HA) database, Basic-tier Redis, scale-to-zero AI service, night mode; paid vendor tiers deferred to a post-launch "vendor wave" |
| Infrastructure as Code: **Terraform** (≥ 1.7, Google provider ~> 6) with state in GCS | Every environment is declared; console changes must be imported back (documented working rules) |
| Two-branch release flow: `develop` → Staging → `main` | Nothing reaches production that has not run on staging; `main` merge = production release |
| Third-party SaaS for identity, payments, video, email, OTP, in-app purchases, invoicing | Availability and pricing partly outside our control; each has a signed-webhook contract into the API |
| Team size and operating hours | Production runs in business hours with **night mode** overnight; staging sleeps by default |
| Costs are reported in **INR** (≈ ₹88/USD) | All budgets, alerts and this document use INR |

---

## 3. Context and scope

### 3.1 Business context

```mermaid
flowchart LR
  R([Riser]) --> WEB[Web app]
  L([Lifter]) --> WEB
  A([Admin]) --> WEB
  R --> MOB[Mobile app]
  L --> MOB
  WEB --> API[Lyftrr API]
  MOB --> API
  API --> AI[AI service]
  API --> CLK[Clerk<br/>identity]
  API --> PAY[Razorpay / RazorpayX<br/>payments · payouts]
  API --> VID[100ms<br/>video]
  API --> EM[Postmark<br/>email]
  API --> OTP[MSG91<br/>phone OTP]
  API --> IAP[RevenueCat<br/>in-app purchases]
  API --> INV[Zoho Books<br/>invoicing]
  API --> LI[LinkedIn<br/>profile connect]
  AI --> GEM[Vertex AI<br/>Gemini · embeddings]
  AI --> WS[Exa / DuckDuckGo<br/>web grounding]
  AI --> LF[Langfuse<br/>LLM tracing]
  API --> PUSH[FCM / APNs<br/>push]
```

### 3.2 Technical context — external systems

| System | Direction | Protocol / auth | Data exchanged | Environment mode |
|---|---|---|---|---|
| **Clerk** | out (verify), in (webhooks) | Clerk backend SDK JWT verification; Svix-signed webhooks (`/api/webhooks/clerk`) | user identity, sessions, `user.created/updated/deleted` | Production instance on `lyftrr.com` (prod); development instance (dev + staging) |
| **Razorpay / RazorpayX** | out (orders, subscriptions, payouts), in (webhooks) | REST with key/secret; HMAC-signed webhooks (`/api/webhooks/razorpay`, `/razorpayx`) | orders, payments, subscriptions, payouts, UTRs | Test mode everywhere until the vendor wave |
| **100ms** | out (rooms, tokens), in (webhooks) | Management JWT; header-secret webhooks (`/api/webhooks/100ms`) | rooms, join tokens, `peer_joined`, `session_ended` | Free tier / dev template |
| **Postmark** | out | Server token | transactional email from `notifications@lyftrr.com` | Production server (prod only; staging deliberately sends nothing) |
| **MSG91** | out | Auth key + template id | phone OTP send/verify | Same account across environments |
| **RevenueCat** | out (API), in (webhook) | Secret API key; webhook secret | mobile subscription events | Sandbox on dev/staging |
| **Zoho Books** | out | OAuth (client id/secret, refresh token) | invoices, GST/IGST tax ids | Prod only |
| **LinkedIn** | out/in (OAuth connect) | OAuth 2.0 redirect to `/api/auth/linkedin-connect/callback` | profile data for onboarding | App per environment redirect |
| **Google / Apple / LinkedIn sign-in** | via Clerk | OAuth handled by Clerk | identity | — |
| **Vertex AI** | out | Attached service account (no key files) | prompts, completions, embeddings (768-dim) | `gemini-3.8-flash` primary, `gemini-3.5-flash` fallback, `text-embedding-004`; `global` endpoint |
| **Exa / DuckDuckGo** | out | API key (Exa) / none | web search results for grounding | Exa: all environments (reflexion step, since 23-Sep-2026); DuckDuckGo salary grounding: all |
| **Langfuse** | out | Public/secret key pair | LLM traces (prompts, outputs, model, latency, tokens) | One project, environment tags `production` / `staging` / `default` (dev); US region |
| **FCM / APNs** | out | Service-account JSON / `.p8` key (file-mounted secrets) | push notifications | prod (mobile) |
| **Cloudflare** | in front of everything | DNS + proxy (orange cloud) | TLS termination at edge, DDoS/WAF shield | Free plan; zones `lyftrr.com` (prod/staging) and `lyftrr.ai` (dev) |
| **GitHub Actions** | CI/CD | Keyless Workload Identity Federation into GCP; SSH deploy key for the dev VPS | container images, deploys | — |

---

## 4. Solution strategy

| Decision area | Strategy |
|---|---|
| Codebase | One **Nx monorepo**: `apps/frontend` (Next.js 16 / React 19), `apps/backend` (Express + Drizzle ORM + BullMQ, TypeScript, Node 20), `apps/AI` (FastAPI + Celery, Python 3.12), shared `libs/*` |
| Deployables | Three container images (frontend, backend, ai) run as **five Cloud Run services**: the backend image runs both the API and — via a second entrypoint — the background **worker**; the AI image runs both the FastAPI service and the **Celery** worker |
| Data | **One PostgreSQL 16 database** (Cloud SQL, private IP) shared by backend and AI, with **pgvector** for the retrieval corpus; **one Redis 7** (Memorystore) for queues, pub/sub, caches and rate limits |
| Long-running work | Asynchronous by design: BullMQ jobs (trajectory generation, escrow release, notifications, sweeps), Celery RAG jobs, Cloud Run Jobs for migrations and nightly cleanup; progress streamed to the browser over **SSE** |
| AI | Vertex AI Gemini through a provider abstraction with **retry + model fallback** (3.8 Flash → 3.5 Flash), hybrid retrieval (lexical + dense + fusion), schema-validated JSON with reflection, deterministic fallbacks so the product never hard-fails |
| Identity | **Clerk** for end-user authentication; backend verifies JWTs; roles carried in the database and Clerk metadata |
| Edge | Cloudflare (DNS + proxy) → Google global HTTPS load balancer (Cloud Armor admits only Cloudflare) → Cloud Run |
| Infrastructure | Terraform with one reusable `environment` module instantiated for **production** and **staging**; shared platform (network, load balancer, registry, monitoring) in the root |
| Release | `develop` (auto-deploy to dev VPS) → manual promote to **Staging** → merge to `main` (auto-deploy to production with migrations before rollout) |

---

## 5. Building block view

### 5.1 Level 1 — the whole system

```mermaid
flowchart TB
  subgraph Clients
    WEB[Web app<br/>Next.js]
    MOB[Mobile app<br/>separate repository]
  end
  subgraph Platform["Lyftrr platform (Cloud Run, asia-south1)"]
    API[lyftrr-api<br/>Express REST + SSE + webhooks]
    WRK[lyftrr-worker<br/>BullMQ workers]
    AIS[lyftrr-ai<br/>FastAPI]
    CEL[lyftrr-ai-celery<br/>Celery]
    JOBS[Cloud Run Jobs<br/>migrate · ai-migrate · cleanup · redis-purge]
  end
  subgraph Data["Private VPC"]
    PG[(Cloud SQL<br/>Postgres 16 + pgvector)]
    RD[(Memorystore Redis 7)]
  end
  GCS[(Cloud Storage<br/>uploads · private attachments)]
  WEB --> API
  MOB --> API
  API --> PG & RD & GCS
  WRK --> PG & RD
  WRK -- "X-Internal-Api-Key" --> AIS
  API -- "X-Internal-Api-Key" --> AIS
  AIS --> PG & RD
  CEL --> RD & PG
  JOBS --> PG
```

| Block | Responsibility | Technology |
|---|---|---|
| **Web app** (`lyftrr-frontend`) | Sign-in/up (Clerk), onboarding, trajectory UX, connect/booking, live sessions, lifter dashboard, admin | Next.js 16, React 19, Clerk SDK, Razorpay checkout.js, 100ms SDK; `NEXT_PUBLIC_*` baked at build |
| **Mobile app** | Same product surface for Risers/Lifters on iOS/Android; in-app purchases via RevenueCat; push notifications | Maintained in a separate repository by the mobile team; integrates only through the public API, Clerk and RevenueCat webhooks |
| **API** (`lyftrr-api`) | REST under `/api/*`, SSE event streams, inbound webhooks, admin, health | Express, Drizzle ORM, Zod validation, pino logging |
| **Worker** (`lyftrr-worker`) | 12 BullMQ workers: trajectory jobs, escrow release, notification dispatch, transactional email, subscription activation, role resolution, baseline anchors, lifter/peer match caches, session reminder / reliability / response-expiry sweeps | Same backend image, entrypoint `dist/worker-main.js`, exactly 1 instance |
| **AI service** (`lyftrr-ai`) | Internal endpoints: trajectory paths/milestones/derivations/refine/curate-focus, taxonomy role resolution, adaptive baseline questionnaire; RAG search | FastAPI, google-genai SDK, pgvector, rapidfuzz |
| **Celery** (`lyftrr-ai-celery`) | Asynchronous RAG jobs | Celery over Redis, exactly 1 instance |
| **Jobs** | `lyftrr-migrate` (Drizzle migrations + bootstrap), `lyftrr-ai-migrate` (AI SQL), `lyftrr-plan-selections-cleanup` (nightly 02:00 UTC via Cloud Scheduler), `lyftrr-redis-purge` (on-demand cache purge by prefix) | Cloud Run Jobs |
| **Postgres** | System of record + RAG corpus | Cloud SQL Postgres 16, pgvector HNSW |
| **Redis** | BullMQ queues, Celery broker/results, SSE pub/sub, caches (`lyftrr:*` prefixes), rate limits, OAuth/CSRF state | Memorystore Redis 7.0, 1 GB Basic |
| **Cloud Storage** | Public uploads (avatars) and private attachments (signed URLs) | `lyftrr-uploads-prod`, `lyftrr-private-prod` (+ `-staging` twins) |

### 5.2 Level 2 — API route groups

| Route group | Responsibility | Main tables |
|---|---|---|
| `/api/auth/*` | Clerk callbacks, LinkedIn connect OAuth, sign-out | `oauth_providers`; Redis CSRF/state |
| `/api/onboarding` | Riser/Lifter drafts, consent, completion, resume parsing (file processed in memory, never stored) | `profiles`, `consent_records`, `user_skills` |
| `/api/users` | Profile, settings, avatar upload, ROI, account reset/deletion | `users`, `user_settings` |
| `/api/connect`, `/api/lifters`, `/api/skills` | Discovery, match scoring, availability, skills catalogue | `lifter_skills`, `availability`, `skills` |
| `/api/sessions` | Booking state machine, payment verification, video room, disputes, feedback | `sessions`, `session_payments`, `lifter_payouts`, `session_disputes` |
| `/api/payments` | Plans, subscriptions, promo codes | `plans`, `subscription_records`, `promo_codes` |
| `/api/trajectory`, `/api/baseline` | Enqueue AI jobs, SSE streams, path selection, refinement, questionnaire | `career_trajectories`, `trajectory_*` |
| `/api/lifter` | RazorpayX contact / fund-account registration, earnings | `lifter_fund_accounts` |
| `/api/notifications`, `/api/dashboard` | In-app notifications (+ SSE), dashboard aggregates, pulse check-ins | `in_app_notifications` |
| `/api/admin/*` | Plans, skills, verification, taxonomy, disputes, stuck payouts, metrics | admin-only |
| `/api/webhooks/*` | Clerk, Razorpay, RazorpayX, 100ms, RevenueCat — raw-body signature verification, mounted before JSON parsing | — |
| `/health`, `/admin/queues` | Health probe; Bull Board (basic auth) | — |

### 5.3 Level 2 — AI service

| Component | What it does |
|---|---|
| `/internal/trajectory/*` | generate-paths, generate-milestones, enrich-derivations, refine, curate-focus, summary, scoped recalculation — called only with the internal API key |
| `/internal/taxonomy/*` | Role resolution (alias + skill-overlap scoring, LLM adjudication of close calls), alias proposals, role synthesis |
| `/internal/baseline/*` | Adaptive questionnaire: anchors, session plan, answer scoring |
| Retrieval | Lexical (Postgres full-text + trigram + rapidfuzz) + dense (pgvector HNSW, 768-dim) → reciprocal-rank fusion |
| Generation | Gemini 3.8 Flash (3.5 Flash fallback on persistent rate limiting), JSON schema validation with reflective retries, optional web grounding (Exa, DuckDuckGo), deterministic fallbacks |
| Caching | Redis prefixes `lyftrr:deriv:*` (30 days), `lyftrr:actions:*`, `lyftrr:bars:*` (questionnaire anchors, keep), `lyftrr:ragjob:*` (job state, keep), `lyftrr:ground:*` (web grounding, 7 days) |
| Tracing | Langfuse — every generation records the model that actually answered |

### 5.4 Data groups (single Postgres database `lyftrr`)

| Group | Tables |
|---|---|
| Identity & consent | `users`, `profiles`, `user_settings`, `oauth_providers`, `consent_records`, `verification_status`, `plan_selections` |
| Marketplace & money | `sessions`, `session_payments`, `lifter_payouts`, `lifter_fund_accounts`, `session_disputes`, `session_feedback`, `service_offerings`, `availability`, `plans`, `subscription_records`, `promo_codes` |
| Skills & taxonomy | `skills`, `user_skills`, `lifter_skills`, `role_tracks`, `role_levels`, `role_aliases`, `role_level_skills`, `taxonomy_editorial_queue` |
| Trajectory (per user) | `career_trajectories`, `trajectory_path_options`, `trajectory_stages`, `trajectory_milestones`, `trajectory_skills`, `trajectory_activities`, `trajectory_generation_jobs`, `trajectory_update_changes`, `trajectory_reality_checks` |
| RAG corpus | catalogue documents: JSONB + `tsvector` + `vector(768)` (HNSW index) |
| Operations | `audit_logs` (append-only, trigger-enforced), `in_app_notifications`, `skill_search_events` |

Schema changes: backend via Drizzle migrations (`apps/backend/src/db/migrations`, through 0082 as of 22-Sep-2026), AI via
plain SQL (`infra/sql/*.sql`, through 021). Both run as Cloud Run Jobs **before** services roll.

---

## 6. Runtime view

Detailed sequence diagrams for every flow are in `current-architecture-asbuilt.md`; the four that matter most:

### 6.1 Sign-up and user synchronisation

```mermaid
sequenceDiagram
  actor U as User
  participant FE as Web/Mobile
  participant CLK as Clerk
  participant API as lyftrr-api
  participant DB as Postgres
  U->>FE: sign up (email OTP / phone OTP / Google / Apple / LinkedIn)
  FE->>CLK: hosted flow → session JWT
  CLK->>API: webhook user.created (Svix-signed, raw body)
  API->>DB: insert users + settings + profile, audit USER_CREATED
  FE->>API: request with Authorization: Bearer <JWT>
  API->>API: verify JWT (Clerk SDK) → users.clerk_id
```

### 6.2 Trajectory generation (asynchronous, streamed)

```mermaid
sequenceDiagram
  actor R as Riser
  participant API as lyftrr-api
  participant RD as Redis
  participant W as lyftrr-worker
  participant AI as lyftrr-ai
  participant G as Vertex AI
  R->>API: GET /api/trajectory/events (SSE)
  R->>API: POST /api/trajectory/generate → 202 with jobId
  API->>RD: enqueue trajectory_jobs and publish queued
  RD->>W: generate_paths
  W->>AI: POST /internal/trajectory/generate-paths (internal key)
  AI->>G: role resolution, retrieval, generation (retry → fallback model)
  AI-->>W: path options
  W->>RD: publish paths_ready → SSE → UI
  R->>API: select path
  API->>RD: enqueue generate_milestones
  RD->>W: job → AI generate-milestones + enrich-derivations
  W->>RD: publish complete → SSE → dashboard
```

### 6.3 Booking → payment → escrow → payout

`session_payments`: created → paid → in_escrow → released (or disputed → released/refunded). Payment verified by
HMAC on the client callback and again by the Razorpay webhook; the escrow release is a **delayed BullMQ job (48 h after
completion)** that a dispute cancels; the payout is created with an idempotency key and confirmed by the RazorpayX
webhook (UTR recorded). Admins can inspect and re-drive stuck payouts.

### 6.4 Live video session

The API validates the join window (start − 5 min … end + 10 min), creates or reuses a 100ms room with a management
token and returns a short-lived join token; 100ms webhooks (`peer_joined`, `session_ended`) move the session to
IN_PROGRESS / COMPLETED, which starts the escrow clock.

---

## 7. Deployment view

### 7.1 Production (Google Cloud, asia-south1)

```mermaid
flowchart TB
  U([Users · webhooks]) --> CF[Cloudflare<br/>DNS + proxy, zone lyftrr.com]
  CF --> LB[Global HTTPS Load Balancer<br/>34.98.122.155 · Cloud Armor: Cloudflare IPs only]
  LB --> FE[lyftrr-frontend<br/>min 1 / max 3]
  LB --> API[lyftrr-api<br/>min 1 / max 5 · SSE 3600 s]
  subgraph CR["Cloud Run services (serverless VPC egress)"]
    FE
    API
    WRK[lyftrr-worker<br/>1 / 1 · CPU always on]
    AI[lyftrr-ai<br/>0 / 3 · ingress internal]
    CEL[lyftrr-ai-celery<br/>1 / 1]
    J[Jobs: migrate · ai-migrate · cleanup ← Scheduler 02:00 UTC · redis-purge]
  end
  API --> AI
  WRK --> AI
  subgraph VPC["VPC 'lyftrr' · Private Service Access · Cloud NAT"]
    SQL[(Cloud SQL lyftrr-prod-pg<br/>Postgres 16 · 1 vCPU / 3.75 GB · 20 GB SSD<br/>zonal · private IP · PITR)]
    RED[(Memorystore lyftrr-redis<br/>Redis 7 · 1 GB Basic · AUTH)]
  end
  API & WRK & AI & CEL & J --> SQL
  API & WRK & AI & CEL --> RED
  API --> GCS[(Cloud Storage<br/>uploads · private)]
  API & WRK & AI --> VER[Vertex AI · global endpoint]
  SM[Secret Manager] -.env at start.-> CR
  AR[Artifact Registry<br/>backend · frontend · ai] -.images.-> CR
  GH[GitHub Actions] -.WIF, keyless.-> AR
```

| Element | Detail |
|---|---|
| Edge | Cloudflare proxies `app.lyftrr.com` and `api.lyftrr.com`; the load balancer's Cloud Armor policy `lyftrr-cf-only` rejects anything not from Cloudflare's published ranges; Google-managed certificates on the proxy plus a Cloudflare origin certificate |
| Compute | Cloud Run (2nd gen) services with serverless VPC egress to the private network; the AI service has internal ingress (reachable only from the other services) plus an application-level internal key |
| Identity for workloads | One service account per service (`sa-lyftrr-api`, `-worker`, `-frontend`, `-ai`); Secret Manager access granted per secret per service account; no service-account key files for our workloads |
| Data stores | Cloud SQL private IP only (Cloud SQL Studio is the only interactive access), automated backups 02:30 IST (14 retained) with point-in-time recovery (7 days of logs); Memorystore Basic 1 GB (AUTH on, no persistence) |
| Delivery | GitHub Actions → keyless Workload Identity Federation → build three images → run migration jobs → deploy five services → load-balancer smoke check |
| Cost posture | Approved ₹19,500–26,500/month; **night mode** (min-instances 0, SQL stopped, two alerts silenced) overnight ≈ ₹165–235/day burn; budget alerts at 80 % / 100 % of ₹26,500 |

### 7.2 Staging (same project, own data layer)

Mirror of production at the smallest tiers: `lyftrr-*-staging` services (all min 0), `lyftrr-staging-pg`
(db-g1-small, no backups), `lyftrr-redis-staging` (1 GB), own service accounts and secrets, `staging.lyftrr.com` /
`api-staging.lyftrr.com` behind the same load balancer. Since 22-Sep-2026 staging carries the dev environment's
test-tier vendor credentials and feature flags, so a `develop` build can be exercised end-to-end before a production
release. Default posture: **asleep** (SQL stopped); woken for a test window.

### 7.3 Dev (Hostinger VPS, Mumbai)

Docker Compose (`backend`, `frontend`, `ai`, `ai-celery`, `redis`, `caddy`) behind Caddy and Cloudflare on
`dev-app.lyftrr.ai` / `dev-api.lyftrr.ai` / `dev-ai.lyftrr.ai`; database is Cloud SQL `lyftrr-dev-pg` (db-f1-micro,
public IP with authorised networks). Deployed automatically on every push to `develop` over SSH with a repository
deploy key. Runs API and workers in one process (development posture).

### 7.4 Environments at a glance

| | Dev | Staging | Production |
|---|---|---|---|
| Platform | VPS, Docker Compose | Cloud Run | Cloud Run |
| Branch → trigger | push `develop` (auto) | manual promote from `develop` | push `main` (auto, gated) |
| Database | Cloud SQL db-f1-micro (public IP, allow-listed) | Cloud SQL db-g1-small, private | Cloud SQL 1 vCPU / 3.75 GB, private, PITR |
| Vendor keys | test/dev | test/dev (mirrors dev) | test at launch; live keys = vendor wave |
| Cloudflare zone | `lyftrr.ai` | `lyftrr.com` | `lyftrr.com` |
| Posture | always on | asleep by default | business hours + night mode |

---

## 8. Cross-cutting concepts

### 8.1 Authentication and authorisation
End users authenticate with Clerk (email OTP, phone OTP via MSG91, Google, Apple, LinkedIn). The API verifies the
Clerk JWT on every request and maps it to `users.clerk_id`; roles (Riser, Lifter, dual-role, Admin) are enforced in
route guards. Service-to-service calls to the AI service carry an internal API key; Cloud Run ingress on the AI service
is internal-only. Details: `Lyftrr-Security-Documentation.md`.

### 8.2 Configuration and environment gates
Runtime configuration is environment variables (Zod schema in the backend, pydantic `Settings` in the AI service).
Production posture is expressed as gates: `WORKERS_ENABLED=false`, `RUN_MIGRATIONS_ON_BOOT=false`,
`SCHEDULE_CLEANUP_ON_BOOT=false` on the API (dev runs all three `true` on the same image). Feature flags for the AI
pipeline (action authoring, role synthesis, reflexion) are set on **both** AI services.

### 8.3 Asynchrony, idempotency and delivery
Long work is queued (BullMQ / Celery); the browser receives progress over SSE with polling as backstop. Webhooks are
verified on the raw body and processed idempotently; payouts use idempotency keys; the escrow release is a delayed job
that disputes cancel.

### 8.4 Observability
Structured JSON logs (pino) with request-class labels and correlation ids → Cloud Logging (30-day default bucket);
uptime checks, six alert policies and a billing budget in Cloud Monitoring; LLM traces in Langfuse with environment tags.
Details: `Lyftrr-Monitoring-and-Disaster-Recovery.md`.

### 8.5 Caching
Redis is a cache and coordination layer, never a system of record. Prefixes and TTLs are documented; purging is done
by prefix through the `lyftrr-redis-purge` job (protected prefixes refused; full flush never).

### 8.6 AI reliability
Retry with exponential backoff on 429/5xx, model fallback (3.8 → 3.5 Flash), schema reflection for malformed JSON,
deterministic fallbacks (catalogue slice → stubs) so a user request never hard-fails; every call traced.

### 8.7 Data residency
Postgres, Redis, buckets, secrets and logs reside in **asia-south1 (Mumbai)**. Exceptions to note: Vertex AI Gemini is
called on the `global` endpoint (processing location not India-pinned — accepted 16-Sep-2026 because Gemini 3.8 Flash is
served only there); Langfuse traces (prompts and outputs) are stored in Langfuse's US region; Clerk, Razorpay, 100ms,
Postmark, MSG91, RevenueCat and Zoho store their own data per their terms.

---

## 9. Architecture decisions

| Date | Decision | Rationale | Consequence |
|---|---|---|---|
| 2026-07-21 | Cloud Run + Terraform on GCP asia-south1 | GCP already hosted Cloud SQL and Vertex; serverless fits bursty, low-steady-state traffic; lean budget | No cluster to run; per-service scaling; cold starts on min-0 services |
| 2026-07-27 | New production database, clean start (no dump/restore from dev) | Dev data was test data; clean schema history | Migrations must be applied in historical checkpoints on an empty database (Postgres enum rule) |
| 2026-07-27 | Single Postgres + pgvector for both backend and AI | One system of record, no vector-store vendor, simple backups | Schema changes from two apps against one database — coordinated through the migrate jobs |
| 2026-07-28 | Workers split from the API process in production | Independent scaling, predictable API latency | Same image, second entrypoint; dev keeps the single-process posture |
| 2026-07-30 | Lean tiers: zonal Cloud SQL, Basic Redis, scale-to-zero AI, night mode | Approved budget ₹19,500–26,500/month | Accepted single-zone risk; Redis has no persistence (jobs re-derivable from database state) |
| 2026-08-05 | Private-IP-only databases; Cloud SQL Studio is the only interactive access (public IP / Auth Proxy rejected) | Minimise attack surface | DB tooling runs in the browser console; migrations only via jobs |
| 2026-08-10 | Keyless CI: Workload Identity Federation, no service-account key files | Remove long-lived credentials from GitHub | Deployer SA impersonated per run; the only user-managed key in the project is RevenueCat's (held in its dashboard) |
| 2026-08-12 | Clerk production instance on `lyftrr.com`; final hostnames `app.` / `api.lyftrr.com` | Vendor-managed identity, SSO | Clerk webhook is the source of user rows; dev/staging share the Clerk development instance |
| 2026-08-26 | Staging environment in the same project with its own data layer; asleep by default | Quality gate before `main`; ~₹4,000–5,000/month | Nothing reaches `main` without a staging run |
| 2026-08-26 | Never `terraform -target`; staging sleep = stop SQL only | A targeted destroy cascaded into the shared load balancer (8-minute production outage) | Staging Redis stays on (~₹2,000–2,500/month) |
| 2026-09-07 | Cloudflare proxy in front of production + Cloud Armor "Cloudflare only" | DDoS/WAF shield; origin not reachable directly | Google-managed certificates cannot renew behind the proxy — the Cloudflare origin certificate serves; managed certs to be removed before Nov-2026 |
| 2026-09-16 | Gemini 3.8 Flash primary, 3.5 Flash fallback, Vertex `global` endpoint (manager decision) | Half the cost of 3.5 Flash, better quality; 3.8 available only on the global endpoint | No India-only processing guarantee for LLM calls (accepted) |
| 2026-09-16 | Terraform modularised: one `environment` module for prod and staging (state-only refactor) | Two environments from one definition; drift-free | Per-environment inputs live in `environments.tf`; import blocks for console-created resources |
| 2026-09-17 | Alert recipients as a list (operator, client leads, shared infra mailbox) | No single point of contact | Add a recipient = one line + apply |
| 2026-09-22 | Staging mirrors the dev environment's test-tier credentials and flags | Test `develop` end-to-end on the `.com` zone with production-shaped infrastructure | Vendor dashboards must list staging endpoints; Postmark and push keys deliberately absent on staging |

---

## 10. Quality requirements (scenarios)

| Quality | Scenario | Measure / current state |
|---|---|---|
| Availability | A Cloud Run instance crashes | Cloud Run replaces it; uptime check every 60 s on `api.lyftrr.com/health`, alert after 3 minutes |
| Availability | Zone `asia-south1-c` outage | Cloud SQL is zonal: outage until restore from backup/PITR (see the DR document); HA is a one-flag upgrade when budget allows |
| Responsiveness | Interactive API call from India | Backend p50 ≈ 1–25 ms; edge adds ≈ 120–290 ms through Cloudflare's Indian PoPs for the `.com` zone (measured 22-Sep-2026) |
| Responsiveness | Trajectory generation | Asynchronous; typical 20–120 s depending on Vertex latency and retries; progress streamed; job deadline 600 s |
| Scalability | College event: 300 sign-ups/hour, 400 concurrent SSE streams, 50 RPS | Max-instance caps (api 5, frontend 3, ai 3); event runbook pre-warms min-instances; sizing model in `Lyftrr-Sizing-Calculator.html` |
| Security | Stolen JWT | Short-lived Clerk sessions; per-request verification; secrets never in code |
| Cost | Month-end | Budget alerts at 80 % / 100 % of ₹26,500; night mode overnight; staging asleep |

---

## 11. Risks and technical debt

| Risk / debt | Impact | Mitigation / plan |
|---|---|---|
| Zonal (non-HA) production database | Zone outage = downtime until restore | Backups + PITR; HA flag when budget allows |
| Redis Basic tier has no persistence | Queued/delayed jobs (e.g. 48-hour escrow releases) are lost if Redis fails | State of record is in Postgres; admin "stuck payouts" tooling re-drives; a periodic database-driven sweep is recommended |
| Cloudflare Free-plan edge routing for the `lyftrr.ai` (dev) zone | Dev requests served from Europe: +300–700 ms per request (22-Sep finding) | Options: plan upgrade, move dev under `lyftrr.com`, or take dev off the proxy |
| Google-managed certificates on the load balancer cannot renew behind Cloudflare | Expired certificate must never be selected | Remove them before ~10-Nov-2026 (Cloudflare origin certificate serves) |
| Backend → AI HTTP calls held open for minutes | Node's default 300 s headers timeout fires before the job deadline; mislabelled as "AI unavailable" | Configure undici timeouts or make generation asynchronous end-to-end (backend team) |
| Per-IP rate limiting | Testers behind one office IP share a bucket (429s) | Key authenticated requests on user id |
| Single-process dev posture (API + workers) | Dev latency not representative under load | Acceptable for dev; staging has the production posture |
| Terraform Phase 3 (separate state per environment) not done | One state file for prod + staging | Planned after handover; state backups exist |
| Vendor test tiers at launch | No real payments/payouts, free-tier limits | Vendor wave (Razorpay/RazorpayX KYC first) |
| Mobile app not in this repository | Architecture of the client itself not covered here | Mobile team's repository/documentation |

---

## 12. Glossary

| Term | Meaning |
|---|---|
| **Riser / Lifter** | Learner (buyer) / mentor (seller) roles on the marketplace |
| **Trajectory** | AI-generated career plan: path options → stages → milestones → skills → activities |
| **Baseline** | Adaptive questionnaire that measures a Riser's proficiency |
| **Reflexion** | AI self-check step that re-evaluates a generated path (uses web search) |
| **Escrow** | Payment held after a session; released to the Lifter 48 h later unless disputed |
| **Night mode** | Evening cost posture: services to min 0, SQL stopped, two alerts silenced |
| **Vendor wave** | Post-launch switch from test/free tiers to live vendor accounts |
| **WIF** | Workload Identity Federation — keyless GitHub → GCP authentication |
| **PITR** | Point-in-time recovery for Cloud SQL (7 days of transaction logs) |
| **PoP** | Cloudflare point of presence (edge data centre) |

---

### Dependencies (runtime and tooling)

| Layer | Versions |
|---|---|
| Frontend | Next.js 16, React 19, Clerk SDK, Razorpay checkout.js, 100ms web SDK |
| Backend | Node 20, Express, Drizzle ORM, BullMQ, Zod, pino, `@clerk/backend`, `pg` |
| AI | Python 3.12, FastAPI, Celery, google-genai (Vertex), pgvector, rapidfuzz, Langfuse SDK v3 |
| Data | PostgreSQL 16 + pgvector (Cloud SQL), Redis 7.0 (Memorystore) |
| Infrastructure | Terraform ≥ 1.7 (team on 1.12), Google provider ~> 6, GitHub Actions, Docker (Caddy 2 on dev) |
| Managed services | Cloud Run, Cloud SQL, Memorystore, Cloud Storage, Secret Manager, Artifact Registry, Cloud Logging/Monitoring, Cloud Scheduler, Cloud Armor, Vertex AI |
