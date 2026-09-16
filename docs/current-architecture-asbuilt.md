# Lyftrr — Current Implemented Architecture (As-Built)

> **What is running today**, service by service, with component maps and sequence diagrams (AI and non-AI flows).
> Verified against the codebase on 2026-07-28 (branch `plan_for_prod`, latest develop).
> Deployed on the dev environment (Hostinger VPS, docker-compose behind Caddy + Cloudflare). Target production state: [production-architecture-gcp.md](./production-architecture-gcp.md).
> PDF version for sharing: `docs/Lyftrr-Current-Architecture-AsBuilt.pdf`.

## 1. System overview

Lyftrr is a career-coaching marketplace: **Risers** get an AI-generated career trajectory and book paid 1:1 video sessions with vetted **Lifters**. Three deployables share one Postgres (+pgvector) and one Redis.

```mermaid
flowchart LR
  subgraph B["Browser"]
    UI["Next.js 16 UI"]
    CSDK["Clerk SDK"]
    RJS["Razorpay checkout.js"]
    HSDK["100ms SDK (WebRTC)"]
  end
  subgraph VPS["Hostinger VPS (docker compose)"]
    CADDY["Caddy TLS proxy"]
    FE["frontend :3000"]
    subgraph BE["backend :4000 (Express)"]
      RT["API routers /api/*"]
      WK["BullMQ workers (in-process)"]
    end
    AI["AI service :8000 (FastAPI)"]
    CEL["Celery worker (RAG jobs)"]
    RD[("Redis")]
  end
  PG[("Cloud SQL Postgres 16 + pgvector")]
  subgraph EXT["External SaaS"]
    CLK["Clerk"]
    RZP["Razorpay + RazorpayX"]
    HMS["100ms"]
    VER["Vertex AI Gemini + embeddings"]
    GCS["Cloud Storage"]
    DDG["DuckDuckGo search"]
  end
  UI --> CADDY --> FE
  UI -- "Bearer JWT" --> RT
  CSDK <--> CLK
  RJS <--> RZP
  HSDK <--> HMS
  RT --> PG & RD & VER & GCS
  WK <--> RD
  WK --> PG
  WK -- "X-Internal-Api-Key" --> AI
  AI --> PG & VER & DDG
  AI <--> RD
  CEL <--> RD
  CLK & RZP & HMS -- "signed webhooks" --> RT
```

All four inbound webhooks (Clerk/svix, Razorpay, RazorpayX, 100ms) are signature/header-verified on the raw body, mounted before JSON parsing.

## 2. Frontend (`apps/frontend`) — Next.js 16, React 19

| Area | What it does | Key implementation |
|---|---|---|
| Auth (`/sign-in`, `/auth/*`) | Clerk sign-in/up, OTP, 2FA, OAuth (Google/Apple/LinkedIn) | `src/proxy.ts` clerkMiddleware: admin forced to admin home, incomplete onboarding → `/onboarding` |
| Onboarding (`/onboarding/*`) | Riser/Lifter multi-step capture, consent, resume autofill, lifter verification | Zustand persisted store; draft autosave `PATCH /api/onboarding/:flow/draft`; resume multipart → `/api/onboarding/parse-resume` |
| Trajectory (`/trajectory/*`) | Generation UX, path selection, roadmap, refine | SSE via `fetchEventSource` (Bearer) + backstop polling (`lib/trajectory-polling.ts`) |
| Connect (`/connect`) | Browse/match lifters | `GET /api/connect/lifters` |
| Booking/payments (`/book-session*`, `/checkout`) | Session payment + subscriptions | Razorpay `checkout.js`; 3-field signature verified server-side |
| Live sessions (`/live-sessions`) | Video call: A/V, screen share, chat | `@100mslive/hms-video-store`; token from `POST /api/sessions/:id/room` |
| Lifter (`/dashboard-lifter*`) | Earnings, sessions, payout setup | `/api/lifter` fund accounts |
| Admin (`/admin/*`) | Plans, skills, verification review | Clerk `privateMetadata.role=admin` |

API client: `lib/authed-fetch.ts` attaches a fresh Clerk Bearer token per call and reloads the Clerk session when the backend signals `SESSION_REFRESH_HEADER`.

## 3. Backend (`apps/backend`) — Express + Drizzle

| Route group | Responsibility | Key services / tables |
|---|---|---|
| `/api/auth/*` | Clerk callback/link/sign-out, LinkedIn connect OAuth | `services/auth/*`, Redis CSRF/state |
| `/api/onboarding` | Drafts, consent, completion, resume parsing | `onboarding.service`, `resume-parser.service` (Gemini); `profiles`, `consent_records`, `user_skills` |
| `/api/users` | Profile, settings, avatar (GCS), ROI | `user-profile.service`, `lib/gcs.ts` |
| `/api/connect`, `/api/lifters`, `/api/skills` | Discovery, match scoring, availability, catalog | `connect-lifters.service`, `lifter-match.service` |
| `/api/sessions` | Booking state machine, payment verify, video room, disputes | `sessions.service`, `session-payment.ts`, `video.service`; `sessions`, `session_payments`, `lifter_payouts`, `session_disputes` |
| `/api/payments` | Subscription plans/orders, promos | `lib/razorpay.ts`; `plans`, `subscription_records`, `promo_codes` |
| `/api/trajectory`, `/api/baseline` | Enqueue AI jobs, SSE streams, path select, refine | `trajectory.service`, `trajectory-job-processor`; `career_trajectories`, `trajectory_*` |
| `/api/lifter` | RazorpayX contact/fund-account registration | `lib/razorpayx.ts` |
| `/api/admin/*` | Plans/skills/verification/taxonomy/disputes | `require-admin` (Clerk private metadata) |
| `/api/webhooks/*` | Clerk, Razorpay, RazorpayX, 100ms (raw body verified) | mounted before `express.json()` |
| `/health`, `/admin/queues` | Health; Bull Board (basic auth) | — |

**Workers (in the API process today):** `escrow_release` (BullMQ, conc. 5, 3 attempts/exp backoff — RazorpayX payout 48h after completion, dispute-cancellable) · `trajectory_jobs` (conc. 2, 1 attempt + app-level retry/escalation — calls AI service, persists, publishes SSE) · `skill_promotions` (durable backlog, no consumer) · plan-selections cleanup (in-process 02:00 UTC timer).

**Middleware order:** raw webhooks → CORS allowlist → JSON → pino logging/correlation → health → in-memory rate limits (auth 5/min, booking 20/min, AI 10/min, general 100/min) → routers. Auth per-route via `@clerk/backend verifyToken`.

## 4. AI service (`apps/AI`) — FastAPI + Celery

| Component | What it does |
|---|---|
| `/internal/trajectory/*` (7 endpoints) | generate-paths, generate-milestones, enrich-derivations, refine, curate-focus, scoped-recalc, drift-regen — called only by the backend worker with `X-Internal-Api-Key` |
| `/internal/taxonomy/*` | Role resolution (alias + skill-overlap scoring vs `role_level_skills`, core×2/nice×1 + YoE bonus), alias proposals |
| `/internal/baseline/*` | Adaptive questionnaire: anchors, session plan, BARS answer scoring |
| `/trajectories/*` (public) | Search + RAG Q&A, sync and async (Celery job, Redis state `lyftrr:ragjob:*`, 7-day TTL, poll-based progress) |
| Hybrid retrieval | Lexical (Postgres FTS + trigram + rapidfuzz rerank) + dense (text-embedding-004 768-dim, pgvector HNSW cosine) + optional SPLADE sparse → RRF fusion (k=60) |
| Generation + fallbacks | If retrieval insufficient (rank<40 / fit<60): Gemini 3.8 Flash (3.5 Flash as rate-limit fallback, Vertex `global` endpoint) generates a catalog entry, optionally grounded with live salary data (DuckDuckGo → LLM extraction), persisted with embeddings; terminal fallbacks = catalog slice → deterministic stubs (never hard-fails) |
| Derivation + personalization | Per-milestone LLM skill derivation + activity tagging, then personalization (drop cleared skills, order by gaps); cached by taxonomy version + content hash |
| Schema reflection | LLM JSON validated; errors fed back for regeneration (≤2 retries) — wired into drift-regen |
| LLM abstraction | `llm/factory`: Vertex Gemini / vLLM-OpenAI-compatible / Ollama / mock; deterministic fallback when LLM unavailable; optional Langfuse tracing (off by default) |

## 5. Data layer (single Postgres `lyftrr` + pgvector)

| Group | Tables |
|---|---|
| Identity | `users`, `profiles`, `user_settings`, `oauth_providers`, `consent_records`, `verification_status`, `plan_selections` |
| Marketplace | `sessions`, `session_payments`, `lifter_payouts`, `session_disputes`, `session_feedback`, `service_offerings`, `availability`, `plans`, `subscription_records`, `promo_codes` |
| Skills/taxonomy | `skills`, `user_skills`, `lifter_skills`, `role_tracks`, `role_levels`, `role_aliases`, `role_level_skills`, `taxonomy_editorial_queue` |
| Trajectory (per user) | `career_trajectories`, `trajectory_path_options`, `trajectory_stages/milestones/skills/activities`, `trajectory_generation_jobs`, `trajectory_update_changes` |
| RAG corpus | `career_trajectories` catalog docs: JSONB + tsvector + `vector(768)` (HNSW) + optional sparsevec |
| Ops | `audit_logs` (append-only trigger), `in_app_notifications` |

Redis: BullMQ (db0, `bull:` prefix) · Celery broker (db0) · SSE pub/sub (`trajectory:events:{userId}`) · RAG job state · skills cache · rate limits · CSRF/OAuth state.

## 6. Sequence diagrams — non-AI flows

### 6.1 Sign-up & user sync (Clerk)

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant FE as Frontend
  participant CLK as Clerk
  participant API as Backend API
  participant DB as Postgres
  U->>FE: open /sign-up
  FE->>CLK: hosted sign-up (email OTP / Google / Apple / LinkedIn)
  CLK-->>FE: session created (JWT)
  CLK->>API: POST /api/webhooks/clerk (svix-signed, raw body)
  API->>API: verify svix signature
  API->>DB: INSERT users + user_settings + profiles, audit USER_CREATED
  API-->>CLK: 200
  FE->>API: authedFetch (Authorization Bearer JWT)
  API->>API: verifyToken (clerk backend SDK), lookup users.clerk_id
  API-->>FE: authorized response
```

### 6.2 Session booking → payment → escrow → payout

`session_payments`: created → paid → in_escrow → released (or disputed → released/refunded). `sessions`: PENDING → ACCEPTED → SCHEDULED → IN_PROGRESS → COMPLETED.

```mermaid
sequenceDiagram
  autonumber
  actor R as Riser
  participant API as Backend API
  participant DB as Postgres
  participant RZP as Razorpay
  actor L as Lifter
  participant HMS as 100ms
  participant Q as Redis (BullMQ)
  participant W as Escrow worker
  participant RX as RazorpayX
  R->>API: POST /api/sessions/book
  API->>DB: INSERT sessions (PENDING)
  API->>RZP: create Order (15% platform fee split)
  API->>DB: INSERT session_payments (created)
  API-->>R: session + orderId
  R->>RZP: Checkout modal - pay
  R->>API: POST /api/sessions/:id/verify-payment (HMAC verify)
  API->>DB: session_payments = paid
  RZP->>API: webhook payment.captured (backup)
  L->>API: POST /api/sessions/:id/accept (fund account required)
  API->>HMS: create room
  API->>DB: PENDING → ACCEPTED → SCHEDULED
  HMS->>API: webhook session_ended
  API->>DB: sessions = COMPLETED
  API->>Q: enqueue escrow_release (delay 48h)
  API->>DB: session_payments = in_escrow
  Q->>W: after 48h (dispute cancels)
  W->>RX: create Payout (idempotency key)
  W->>DB: released + lifter_payouts = processing
  RX->>API: webhook payout.processed/failed/reversed
  API->>DB: payout status + UTR (reversal notifies lifter)
```

### 6.3 Live video session (100ms)

```mermaid
sequenceDiagram
  autonumber
  actor U as Riser or Lifter
  participant FE as Frontend
  participant API as Backend API
  participant HMS as 100ms
  U->>FE: open live session
  FE->>API: POST /api/sessions/:id/room
  API->>API: join-window check (start−5min … end+10min)
  API->>HMS: create/reuse room (management JWT)
  API-->>FE: auth_token (HS256, validity = join window)
  FE->>HMS: hmsActions.join - WebRTC A/V, screen share, chat
  HMS->>API: webhook peer_joined → IN_PROGRESS
  HMS->>API: webhook session_ended → COMPLETED → escrow starts
```

### 6.4 Subscription purchase

```mermaid
sequenceDiagram
  autonumber
  actor R as Riser
  participant FE as Frontend
  participant API as Backend API
  participant RZP as Razorpay
  participant DB as Postgres
  FE->>API: GET /api/payments/plans (+ promo validate)
  FE->>API: POST /api/payments/create-subscription
  API->>RZP: create Subscription
  FE->>RZP: checkout modal
  RZP->>API: webhook subscription.activated
  API->>DB: subscription_records + users.plan
  FE->>API: poll subscription-status until active
```

## 7. Sequence diagrams — AI flows

### 7.1 Career trajectory generation (end-to-end)

```mermaid
sequenceDiagram
  autonumber
  actor R as Riser
  participant FE as Frontend
  participant API as Backend API
  participant RD as Redis
  participant W as Trajectory worker
  participant AI as AI service
  participant PG as Postgres + pgvector
  participant GM as Vertex AI Gemini
  FE->>API: GET /api/trajectory/events (SSE, Bearer)
  API->>RD: SUBSCRIBE trajectory:events:{userId}
  FE->>API: POST /api/trajectory/generate
  API->>PG: trajectory = generating, job = queued
  API->>RD: enqueue trajectory_jobs + publish queued
  API-->>FE: 202 {jobId, generationId}
  RD->>W: job generate_paths (conc. 2)
  W->>AI: POST /internal/trajectory/generate-paths (API key)
  AI->>AI: role resolution (alias + skill overlap)
  AI->>GM: embed query (text-embedding-004)
  AI->>PG: hybrid retrieval (FTS+trigram, HNSW dense, RRF fusion)
  alt retrieval insufficient
    AI->>GM: LLM-generate catalog entry (+ DuckDuckGo salary grounding)
    AI->>PG: persist doc + embedding
  end
  AI-->>W: ≤4 path cards
  W->>PG: persist trajectory_path_options
  W->>RD: publish paths_ready → SSE → FE shows cards
  R->>FE: select path
  FE->>API: POST /api/trajectory/paths/:id/select
  API->>RD: enqueue generate_milestones
  RD->>W: job
  W->>AI: generate-milestones + enrich-derivations
  AI->>GM: derive skills, tag activities, personalize by proficiency
  AI-->>W: milestones payload
  W->>PG: persist stages/milestones/skills/activities, trajectory = ready
  W->>RD: publish complete → FE routes to /dashboardrise
  Note over FE,API: backstop polling /paths + /status (pub/sub has no replay)
```

### 7.2 Resume parsing (onboarding)

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant FE as Frontend
  participant API as Backend API
  participant GM as Vertex AI Gemini
  U->>FE: upload resume (PDF/DOCX)
  FE->>API: POST /api/onboarding/parse-resume (multipart)
  API->>API: extract text in memory (pdf-parse / mammoth)
  API->>GM: extract role, company, skills (gemini-2.0-flash)
  API-->>FE: autofill payload (file never stored)
```

### 7.3 Async RAG job (Celery)

```mermaid
sequenceDiagram
  autonumber
  participant C as Caller
  participant AI as AI service
  participant RD as Redis
  participant CW as Celery worker
  participant PG as Postgres + pgvector
  participant GM as LLM provider
  C->>AI: POST /trajectories/rag/jobs
  AI->>RD: job record + Celery task
  RD->>CW: run_rag_job
  CW->>PG: hybrid retrieval
  CW->>GM: context → LLM answer
  CW->>RD: progress % + result
  C->>AI: GET /rag/jobs/:id (poll)
```

## 8. As-built observations → production-plan mapping

| Current fact | Prod-plan item |
|---|---|
| Workers + nightly timer run inside the API process | Worker split + Cloud Scheduler (MIG-23, code changes 1–4) |
| Migrations run at container startup | CI-run Cloud Run Jobs (MIG-22) |
| Rate limiting in-memory, spoofable header key | Redis limiter + trust proxy (code change 5) |
| AI `/trajectories/*` router unauthenticated, AI publicly reachable | Internal-only ingress in prod (INF-10) |
| Vertex/GCS via mounted SA key file | Attached SA / ADC (MIG-05) |
| SSE via long-lived HTTP through Caddy | LB + 60-min timeouts (MIG-24) |
| No email capability (in-app notifications only) | Postmark (EMN-01/MIG-07) |
