---
title: LYFTRR AI Capabilities & Features Inventory
date: 2026-06-23
type: capabilities-inventory
author: compound-engineering brainstorm
status: current-as-of-codebase
---

# LYFTRR AI Capabilities & Features Inventory

This document describes **what AI capabilities exist in the LYFTRR codebase today**, how they are wired together, and what remains planned (Sprint 6 / spec 006) but not yet implemented. It is grounded in code verification, not roadmap intent alone.

**Last verified:** 2026-06-23 against the `Lyftrr` monorepo.

---

## Executive Summary

LYFTRR’s AI stack is split across three layers:

| Layer | Role | Status |
|-------|------|--------|
| **`apps/AI/`** (Python FastAPI) | Career trajectory catalog, hybrid retrieval, RAG, LLM orchestration | **Live** — production-ready service with extensive test coverage |
| **`apps/backend/`** (Node/Express + BullMQ) | Trajectory job worker, resume parsing, plan gating, SSE progress | **Live (partial)** — stubs when AI service is unset |
| **`apps/frontend/`** (Next.js) | Trajectory generation UI, Rise dashboard, onboarding resume upload | **Live (partial)** — no Pulse or Connect matching UI yet |

**What works today for users:**

- Career trajectory path comparison (3–4 cards), milestone generation, refinement, plan-tier gating, “This Week” focus actions, trajectory update banners
- Resume → profile field extraction during onboarding
- Developer-facing trajectory search and RAG APIs

**What is spec-only (not in production code):**

- **Pulse AI** — proactive home-page insights (8 insight types)
- **8-signal Riser–Lifter matching** — Connect page match scores
- **Gamification XP/badges** — Sprint 6 engagement layer tied to Pulse

---

## Product Principles Governing AI

From `.specify/memory/constitution.md` (Principle II — **AI Enhances, Never Replaces**):

- Pulse AI is **proactive and contextual**, not a chatbot
- Every AI output (trajectory, match explanation, nudge, session prep) must include a **human-readable rationale**
- AI must **never make irreversible decisions** — payments, session confirmations, and verification approvals require a human in the loop

**Non-negotiable performance SLAs (constitution):**

| Capability | SLA |
|------------|-----|
| Career trajectory generation | End-to-end **< 60 seconds** |
| Matching score serving | **< 200 ms** (pre-computed, cached) |
| Pulse insight delivery | **< 10 seconds** from triggering event |

---

## Architecture Overview

```mermaid
flowchart TB
  subgraph frontend [Frontend — Next.js]
    TG["/trajectory/generating"]
    RISE["/rise"]
    ONB["Onboarding resume upload"]
  end

  subgraph backend [Backend — Express + BullMQ]
    TR["/api/trajectory/*"]
    TW["trajectory.worker"]
    RP["resume-parser.service"]
  end

  subgraph ai [AI Service — FastAPI apps/AI]
    GP["POST /internal/trajectory/generate-paths"]
    GM["POST /internal/trajectory/generate-milestones"]
    RF["POST /internal/trajectory/refine"]
    RAG["POST /trajectories/rag"]
    CAT[(career_trajectories + pgvector)]
  end

  subgraph llm [LLM Providers]
    V25["Vertex gemini-3.8-flash (3.5-flash fallback)"]
    V20["Vertex gemini-2.0-flash-001"]
    EMB["text-embedding-004"]
    OLL["Ollama / vLLM / mock"]
  end

  TG -->|SSE + REST| TR
  RISE -->|GET trajectory| TR
  TR --> TW
  TW -->|X-Internal-Api-Key| GP
  TW --> GM
  TW --> RF
  GP --> CAT
  GM --> CAT
  RF --> CAT
  GP --> V25
  GM --> V25
  RF --> V25
  RAG --> CAT
  RAG --> V25
  CAT --> EMB
  ONB --> RP
  RP --> V20
  RAG -.-> OLL
```

**Key architectural decision:** Trajectory generation runs in the **Python AI service** (catalog retrieval + LLM), not via direct Vertex SDK calls from Node — despite spec 006 originally describing Gemini in the backend worker.

---

## 1. AI Service (`apps/AI/`)

The FastAPI service is the intelligence layer for career trajectories. Authoritative endpoint documentation lives in `apps/AI/README.md`.

### 1.1 Service Bootstrap

- **Entry:** `apps/AI/app/main.py`
- **Routers:** health, public trajectories, internal trajectory BFF
- **Startup:** Loads role taxonomy and skills catalog from Postgres (or JSON fallback under `apps/AI/taxonomy/v1/`)

### 1.2 Public API Endpoints

| Method | Path | Purpose | Status |
|--------|------|---------|--------|
| `GET` | `/health` | Health check | Live |
| `GET` | `/trajectories/search` | Lexical/fuzzy catalog search | Live |
| `POST` | `/trajectories/batch` | Batch catalog document lookup | Live |
| `POST` | `/trajectories/rag` | Synchronous RAG Q&A over catalog | Live |
| `POST` | `/trajectories/rag/jobs` | Enqueue async RAG job (Celery) | Live |
| `GET` | `/trajectories/rag/jobs/{job_id}` | Poll job status | Live |
| `POST` | `/trajectories/rag/jobs/{job_id}/retry` | Retry failed RAG job | Live |
| `GET` | `/trajectories/{trajectory_id}` | Single catalog document detail | Live |

**Router:** `apps/AI/app/routers/trajectories.py`

**RAG requirements:**

- Requires a non-mock chat provider (`LLM_CHAT_PROVIDER` ≠ `mock`); mock returns HTTP 503
- Pipeline: hybrid retrieval → optional rank gate → optional on-demand catalog LLM generation → TOON/JSON context → chat completion
- Implementation: `apps/AI/app/services/rag_execute.py`, `rag_toon_context.py`

### 1.3 Internal BFF Endpoints (Node Worker Only)

These routes require header `X-Internal-Api-Key` matching `LYFTRR_INTERNAL_API_KEY`.

| Method | Path | Purpose | Wired from backend? |
|--------|------|---------|---------------------|
| `POST` | `/internal/trajectory/generate-paths` | 3–4 path comparison cards | **Yes** |
| `POST` | `/internal/trajectory/generate-milestones` | Stages, milestones, skills, details cache | **Yes** |
| `POST` | `/internal/trajectory/refine` | In-place trajectory refinement | **Yes** |
| `POST` | `/internal/trajectory/curate-focus` | Exactly 3 monthly focus actions (LLM-first + dual-write week/month) | **Yes** — job processor `refreshThisWeekActions` |
| `POST` | `/internal/trajectory/scoped-recalc` | Single-stage recalc after events | **Yes** — milestone status updates |
| `POST` | `/internal/trajectory/drift-regen` | Full regen + `changeSummary` (batch-safe) | **No** — AI ready; overnight job still follow-up |

**Router:** `apps/AI/app/routers/internal_trajectory.py`

### 1.4 LLM Provider Stack

Factory: `apps/AI/app/llm/factory.py`

| Role | Providers | Default model |
|------|-----------|---------------|
| **Chat** | `mock`, `ollama`, `openai_compatible` / `vllm`, `vertex` / `gemini` | `gemini-3.8-flash` (Vertex, `global` endpoint) with `gemini-3.5-flash` as rate-limit fallback |
| **Embeddings** | `mock`, `vertex` | `text-embedding-004` (768 dimensions) |

**Configuration defaults:** `apps/AI/app/config.py`

| Setting | Default | Notes |
|---------|---------|-------|
| `LLM_CHAT_PROVIDER` | `mock` | RAG fails closed; trajectory worker uses stubs if AI URL unset |
| `LLM_EMBEDDING_PROVIDER` | `vertex` | Must match pgvector column dimension |
| `GEMINI_CHAT_MODEL` | `gemini-3.8-flash` | Primary model for trajectory + RAG |
| `GEMINI_FALLBACK_CHAT_MODEL` | `gemini-3.5-flash` | Used only after the primary's 429 retry budget is exhausted (`FallbackChatProvider`) |
| `GOOGLE_CLOUD_LOCATION` | `global` | Vertex global endpoint — 3.8 Flash is served only from it (404 on regional endpoints) |
| `OLLAMA_CHAT_MODEL` | `llama3.2` | Local dev alternative |
| LLM HTTP timeout | 120s | Vertex, Ollama, OpenAI-compatible |

**Vertex implementation:** `apps/AI/app/llm/providers/vertex_gemini.py` — uses `google-genai` SDK with Application Default Credentials.

**Local/production alternatives documented in** `apps/AI/.env.example`:

- vLLM / OpenAI-compatible HTTP API (currently documented as production chat path)
- Ollama for local development
- Vertex for managed Gemini on GCP

### 1.5 Retrieval & Search Stack

The AI service implements a multi-layer retrieval pipeline for career trajectory catalog rows stored in Postgres with pgvector embeddings.

| Layer | Mechanism | Key files |
|-------|-----------|-----------|
| **Lexical** | Postgres FTS (`search_tsv`), ILIKE, pg_trgm, rapidfuzz rerank | `trajectory_retrieval.py`, `fuzzy_rank.py` |
| **Dense ANN** | pgvector HNSW, cosine distance | `embedding_retrieval.py`, `embedding_vector.py` |
| **Hybrid fusion** | Reciprocal Rank Fusion (RRF), `k=60` default | `hybrid_retrieve.py` |
| **Sparse (optional)** | SPLADE sparse vectors (`SPLADE_ENABLED=0` default) | `splade_embed.py`, `sparse_retrieval.py` |
| **Movement typing** | Vertical / horizontal / IC→mgmt classification | `movement_classify.py` |
| **Profile fit** | Role fuzzy match + skill overlap scoring | `profile_skill_match.py`, `bff_trajectory_catalog.py` |
| **Retrieval gate** | Min rank 40, min profile fit 60 → LLM fallback | `bff_retrieval_gate.py` |
| **On-demand catalog gen** | LLM writes v2.0 JSON catalog row on miss | `trajectory_generation.py`, `trajectory_catalog_fallback.py` |

**Candidate cap:** `SEARCH_CANDIDATE_CAP=120` — max SQL rows before fuzzy rerank.

**Taxonomy & skills:**

- Role levels: `apps/AI/taxonomy/v1/taxonomy.json` or Postgres `role_*` tables
- Skills catalog: `apps/AI/taxonomy/v1/skills.json` or shared Postgres `skills` table
- Loaders: `apps/AI/app/services/taxonomy/`, `apps/AI/app/services/skills/`

### 1.6 Trajectory Generation (BFF) — Detailed Flows

#### Path cards (`generate-paths`)

**Trigger:** Riser completes onboarding → backend enqueues `generate_paths` job → worker calls AI service.

**Pipeline:**

1. Normalize user profile (current role, target role, skills, industry, experience)
2. Classify career movement type (vertical, horizontal, lateral)
3. Run hybrid lexical + dense retrieval against `career_trajectories` catalog
4. Score each candidate with profile-fit (role match + skill overlap)
5. Project top matches into path cards (max **4** cards: `MAX_PATH_CARDS = 4`)
6. If retrieval rank < 40 or profile fit < 60 → LLM generates new catalog row (`trajectory_bff_llm_fallback=true`)
7. Return cards with: path name, match %, salary range INR, ROI indicator, timeline months, skill gap count, effort level

**Key file:** `apps/AI/app/services/bff_trajectory_catalog.py`

#### Milestones (`generate-milestones`)

**Trigger:** Riser selects a path on Screen G → backend enqueues `generate_milestones` job.

**Pipeline:**

1. Load selected catalog document from Postgres
2. Map document JSON → stages, milestones, skills, `detailsCache`
3. If mapping fails → LLM milestone fallback (`trajectory_milestone_fallback.py`)
4. Embed deterministic **This Week** focus curation (3 actions) into payload
5. Persist to backend DB via worker

#### Refinement (`refine`)

**Trigger:** Riser submits refinement form (stage reorder, priorities, free text).

**Pipeline:**

1. LLM enriches stages per user constraints
2. Deterministic merge with existing snapshot
3. Re-curate focus actions
4. Backend classifies changes vs snapshot → may set `trajectory_updated` flag

**Key file:** `apps/AI/app/services/trajectory_refinement.py`

#### Focus curation (`curate-focus`)

**Deterministic — no LLM.** Ranks open milestones and selects exactly **3** `thisWeekActions` for the Rise dashboard.

**Scoring factors:** milestone status (in-progress preferred), stage proximity, pace context, deduplication of action text.

**Key file:** `apps/AI/app/services/trajectory_focus_curation.py`

Also embedded in milestone generation payloads; backend persists in `details_cache.thisWeekActions`.

#### Drift regen & scoped recalc

Implemented in `trajectory_drift.py` and `trajectory_scoped_recalc.py` for adaptive roadmap Types 2 & 3. **Deferred to PI 3** per spec clarification — not wired from backend.

### 1.7 Background RAG Jobs

| Component | File |
|-----------|------|
| Celery app | `apps/AI/app/celery_app.py` |
| Task | `apps/AI/app/tasks/rag_job.py` |
| Redis job store | `apps/AI/app/services/rag_job_store.py` |
| Runner | `apps/AI/app/services/rag_job_runner.py` |

Requires `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND`.

### 1.8 Test Coverage

20+ pytest files under `apps/AI/tests/` covering:

- Hybrid retrieval, SPLADE, movement classification
- BFF path cards, LLM fallback, retrieval gate
- Internal route auth and schemas
- Focus curation, drift, scoped recalc
- RAG execute and milestone fallback

---

## 2. Backend Integration (`apps/backend/`)

### 2.1 Trajectory Worker

**Worker:** `apps/backend/src/workers/trajectory.worker.ts`

**Job kinds:** `generate_paths`, `generate_milestones`, `refine`

**Processor:** `apps/backend/src/services/trajectory-job-processor.ts`

**AI service integration:**

- Calls `AI_SERVICE_URL` + `AI_INTERNAL_API_KEY` when both are set
- **Fallback when unset:** Hard-coded stub paths (2 options) and stub milestones (“Foundation” stage)
- Abort margin: job deadline minus 5 seconds
- SSE “still trying” message at 30 seconds
- On timeout: emits `GEMINI_TIMEOUT`, may fail job or persist stub

**Default job deadline:** `TRAJECTORY_JOB_DEADLINE_MS = 60_000` (`apps/backend/src/config.ts`)

### 2.2 Trajectory HTTP API

**Router:** `apps/backend/src/routes/trajectory.ts`

| Endpoint | Purpose |
|----------|---------|
| `POST /api/trajectory/generate` | Enqueue path generation (202) |
| `GET /api/trajectory/events` | SSE progress stream |
| `GET /api/trajectory/updates` | SSE trajectory update stream |
| `GET /api/trajectory/paths` | Path options for current generation |
| `POST /api/trajectory/paths/:id/select` | Select path → enqueue milestones |
| `GET /api/trajectory` | Full trajectory + plan gating |
| `GET /api/trajectory/refinement-status` | Cooldown and refinement limits |
| `POST /api/trajectory/refine` | Enqueue refinement |
| `PATCH /api/trajectory/dismiss-update` | Clear “What changed?” banner |
| `PATCH /api/trajectory/milestones/:id` | Update milestone status |
| `PATCH /api/trajectory/skills` | Update skill status |
| `GET /api/trajectory/legacy` | Lifter legacy trajectory |

**Business logic:** `apps/backend/src/services/trajectory.service.ts`

### 2.3 Server-Side Plan Gating

Discover (free) plan users receive a **redacted API response** — not client-side blur:

| Field | Discover | Rise / Accelerate |
|-------|----------|-------------------|
| Skill progress detail | Empty / limited | Full |
| This Week actions | Empty | Up to 3 |
| Stage milestones & skills | Empty shells | Full |
| Upgrade CTA | Shown | Hidden |

**Implementation:** `trajectory.service.ts` (~lines 523–566)

### 2.4 Refinement Rules

**File:** `apps/backend/src/services/trajectory-refinement.ts`

| Plan | First refinement | Subsequent refinements |
|------|------------------|------------------------|
| Discover | Blocked | Blocked |
| Rise | Immediate (free) | 5/month max + **7-day cooldown** |
| Accelerate | Immediate | Unlimited, no cooldown |

After refinement, user returns to path comparison screen with regenerated paths.

### 2.5 Trajectory Update Notifications (US7 — Partial)

**Live today:**

- On refine, backend compares new payload vs snapshot
- Significant changes set `trajectory_updated = true` and populate `trajectory_update_changes`
- Rise page shows dismissible “What changed?” banner
- In-app notification record inserted

**Classifier:** `apps/backend/src/services/trajectory-change.ts`

**Not yet live:**

- Configurable significance thresholds (`trajectory-change-config.ts`)
- Push notifications (deferred to PI 5)
- Dedicated badge components from spec

### 2.6 Resume Parsing (Vertex Gemini)

**Separate from trajectory AI** — runs directly in Node backend.

| Setting | Value |
|---------|-------|
| Service | `apps/backend/src/services/resume-parser.service.ts` |
| Model | `gemini-2.0-flash-001` (env: `VERTEX_AI_MODEL`) |
| Timeout | 20 seconds |
| Trigger | Resume upload during onboarding (`apps/backend/src/routes/onboarding.ts`) |

Extracts: current role, skills, experience summary, industry hints → pre-fills onboarding profile fields.

### 2.7 Skills Search (Non-LLM)

`GET /api/skills/search` — Redis-backed catalog search, no LLM involvement.

**Router:** `apps/backend/src/routes/skills.ts`

---

## 3. Frontend AI Surfaces (`apps/frontend/`)

### 3.1 Trajectory Generation Flow

| Page | Route | Behavior |
|------|-------|----------|
| Generating + inline path pick | `/trajectory/generating` | SSE progress, 60s client timeout, path card selection |
| Options (alternate flow) | `/trajectory/options` | Poll `/paths`, SSE on select |
| Refine | `/trajectory/refine` | Loads trajectory + refinement status, submits refine |
| Summary | `/trajectory/summary` | Detail view |
| Rise loading redirect | `/rise/loading` | Redirects to `/trajectory/generating` |

**Key file:** `apps/frontend/src/app/trajectory/generating/page.tsx`

### 3.2 Rise Dashboard

**File:** `apps/frontend/src/app/rise/page.tsx`

| Feature | Source | Notes |
|---------|--------|-------|
| Match %, ROI, timeline | `GET /api/trajectory` | From selected path card |
| Stages & milestones | Same | Gated for Discover |
| **This Week** section | `thisWeekActions` in trajectory payload | Deterministic curation, **not Pulse** |
| **What changed?** banner | `trajectory_updated` flag | Dismissible |
| Refine link | → `/trajectory/refine` | Respects cooldown UI |
| Skill progress UI | Commented out in code | Exists but hidden |

### 3.3 Not Yet Built

| Feature | Spec reference | Status |
|---------|----------------|--------|
| Pulse Insights panel | US6, `contracts/pulse-api.ts` | No components, hooks, or routes |
| Connect matching UI | US5, `contracts/matching-api.ts` | No `/connect` page |
| Home dashboard with Pulse | Sprint 6 Screen Home | Not implemented |
| XP / badges UI | US1, `contracts/gamification-api.ts` | Not implemented |

---

## 4. User-Facing Capability Matrix

| Capability | What the user sees | Status | Primary code |
|------------|-------------------|--------|--------------|
| Career path options | 2–4 cards: match %, salary, ROI, effort, timeline | **Live** (stub without AI URL) | `bff_trajectory_catalog.py`, `generating/page.tsx` |
| Personalized roadmap | Stages, milestones, skills after path select | **Live** (stub on AI miss) | `trajectory_milestone_fallback.py` |
| Trajectory refinement | Reorder stages, set priorities, free text | **Live** | `trajectory_refinement.py`, `refine/page.tsx` |
| Plan gating | Discover sees shells + upgrade CTA | **Live** | `trajectory.service.ts` |
| This Week / Month actions | 3 ranked actions (LLM-first, dual-write) | **Live (AI)** — FE still reads week | `trajectory_focus_llm.py`, `trajectory_focus_curation.py` |
| Trajectory update banner | “What changed?” after significant refine | **Partial** — AI returns grounded `changeSummary`; persist/SSE follow-up | `trajectory_change_summary.py`, `trajectory-change.ts` |
| Resume auto-fill | Role, skills from PDF/DOCX upload | **Live** | `resume-parser.service.ts` |
| Catalog search / RAG | API-only career Q&A | **Live** (needs real LLM) | `rag_execute.py` |
| Pulse insights | Proactive home-page AI cards | **Spec only** | — |
| Expert matching % | Connect best-match sorting | **Spec only** | — |
| Lifter legacy trajectory | Impact path for Lifters | **Partial** — API exists; Rise shows “coming soon” for Lifters | `GET /api/trajectory/legacy` |

---

## 5. Planned AI Features (Spec 006 — Not Yet Implemented)

Source: `specs/006-ai-payments-gamification/spec.md` — **121 tasks, all unchecked** in `tasks.md` as of verification date.

### 5.1 Pulse AI Engine (US6)

**Product intent:** Event-driven, proactive insight generation — **not a chatbot**.

**8 insight types:**

| Type | Example |
|------|---------|
| `nudge` | “You haven't requested a session in 2 weeks” |
| `session_prep` | “Your session with Rajesh is tomorrow — here are prep notes” |
| `progress_summary` | “This week: 2 sessions, 1 milestone, XP gained” |
| `match_suggestion` | “New expert matches your goal role — 94% match” |
| `resource_recommendation` | “Based on your skills gap, this article may help” |
| `milestone_alert` | “You're 80% to your next milestone” |
| `streak_celebration` | “7-day streak! 1.2x XP multiplier active” |
| `next_step_guidance` | “To reach Senior PM, your next step is…” |

**Delivery rules (spec):**

- Max **3 insights per Home page visit** (per HTTP request)
- Max **2 push notifications per day**
- Quiet hours default **10 PM – 8 AM IST** (push held; in-page still shown)
- Generated via **Gemini 2.5 Pro** on **Cloud Pub/Sub** events
- SLA: insight generated and delivered **< 10 seconds** of triggering event

**Missing artifacts:** `pulse_insights` table, `pulse.service.ts`, `/api/pulse/*` routes, `@google-cloud/pubsub` in backend, `PulseInsightsPanel.tsx`, `usePulseInsights.ts`

### 5.2 Real Matching Algorithm (US5)

**8-signal weighted scoring:**

| Signal | Weight |
|--------|--------|
| Skill match | 30% |
| Experience relevance | 20% |
| Role proximity | 15% |
| Industry match | 10% |
| Learning style compatibility | 10% |
| Availability alignment | 8% |
| Engagement level | 5% |
| Growth trajectory similarity | 2% |

**Operational model (spec):**

- Pre-compute all Riser–Lifter pairs **nightly** (BullMQ batch, ~2 AM IST)
- Cache in Redis → serve **< 200 ms**
- Real-time recompute within **5 minutes** on profile update
- Incomplete profile → default **50%** with “Complete your profile” prompt

**Missing artifacts:** `matching.service.ts`, `match_scores` table, Redis `match:*` keys, `libs/utils/match-score.ts`, Connect page UI

### 5.3 Gamification (US1) — AI-Adjacent

XP, badges, streaks, and Lifter metrics feed Pulse insight context. Not implemented in Sprint 6 codebase despite spec completeness.

---

## 6. Critical Distinctions

### 6.1 Path `matchScorePct` ≠ Connect Matching

The **match % on trajectory path cards** measures **profile fit against catalog trajectories** (role fuzzy match + skill overlap in the AI BFF). It is **not** the 8-signal Riser–Lifter matching algorithm for the Connect page.

### 6.2 “This Week” ≠ Pulse

| | This Week (live) | Pulse (planned) |
|--|------------------|-----------------|
| **Trigger** | Milestone state at generation/refine time | User activity events (sessions, streaks, gaps) |
| **Engine** | Deterministic ranking (`trajectory_focus_curation.py`) | Gemini 2.5 Pro via Pub/Sub |
| **Surface** | Rise page | Home page (replaces Priority Actions) |
| **Count** | Exactly 3 | Up to 3 per visit |

### 6.3 Two Gemini Integration Paths

| Use case | Model | Service |
|----------|-------|---------|
| Resume parsing | `gemini-2.0-flash-001` | Node backend (`resume-parser.service.ts`) |
| Trajectory + RAG | `gemini-3.8-flash` primary, `gemini-3.5-flash` fallback (configurable) | Python AI service |

### 6.4 Dev vs Production Defaults

| Setting | Dev default | Effect |
|---------|-------------|--------|
| `LLM_CHAT_PROVIDER=mock` | AI service | RAG returns 503 |
| `AI_SERVICE_URL` unset | Backend | Trajectory worker uses **stub** paths/milestones |
| `SPLADE_ENABLED=0` | AI service | Dense + lexical only (no sparse leg) |

---

## 7. Configuration & Deployment

### 7.1 Environment Variables (AI Service)

See `apps/AI/.env.example` for full list. Critical vars:

```bash
DATABASE_URL=postgresql://...
LYFTRR_INTERNAL_API_KEY=...          # Must match backend AI_INTERNAL_API_KEY
LLM_CHAT_PROVIDER=vertex|vllm|ollama|mock
LLM_EMBEDDING_PROVIDER=vertex
GOOGLE_CLOUD_PROJECT=...
GOOGLE_CLOUD_LOCATION=global                 # 3.8 Flash is served only from the global endpoint
GEMINI_CHAT_MODEL=gemini-3.8-flash
GEMINI_FALLBACK_CHAT_MODEL=gemini-3.5-flash  # used after the primary's 429 retries are exhausted
REDIS_URL=redis://...                # For RAG background jobs
```

### 7.2 Environment Variables (Backend)

```bash
AI_SERVICE_URL=http://127.0.0.1:8000
AI_INTERNAL_API_KEY=...              # Must match LYFTRR_INTERNAL_API_KEY
TRAJECTORY_JOB_DEADLINE_MS=60000
VERTEX_AI_MODEL=gemini-2.0-flash-001 # Resume parsing only
```

### 7.3 Docker Compose (Local)

From repo root — AI stack without Node web apps:

```bash
docker compose -f infra/docker-compose.yml --profile ai-db --profile ai up -d --build postgres redis ai ai-celery
```

Profiles: `ai-db` (Postgres), `ai` (FastAPI + Celery worker). Web apps behind `--profile web`.

### 7.4 Operational Scripts

| Script | Purpose |
|--------|---------|
| `apps/AI/scripts/backfill_trajectory_embeddings.py` | Backfill dense vectors |
| `apps/AI/scripts/backfill_trajectory_sparse_embeddings.py` | Backfill SPLADE sparse vectors |
| `apps/AI/scripts/seed_trajectories.py` | Seed catalog rows |
| `apps/AI/scripts/seed_role_taxonomy.py` | Seed role taxonomy |
| `scripts/provision-vertex-ai-lyftrr-dev.sh` | GCP Vertex provisioning |

---

## 8. Performance & Reliability

| Operation | Target | Code enforcement |
|-----------|--------|------------------|
| Trajectory job (end-to-end) | < 60s | `TRAJECTORY_JOB_DEADLINE_MS`, frontend 60s timeout |
| Trajectory fetch abort margin | deadline − 5s | `trajectory-job-processor.ts` |
| SSE retry hint | 30s | Job processor |
| Resume parse | 20s timeout | `resume-parser.service.ts` |
| LLM provider HTTP | 120s | Vertex/Ollama/OpenAI-compatible providers |
| Match score serve | < 200ms | **Not implemented** |
| Pulse insight | < 10s from event | **Not implemented** |

**Failure behavior (constitution VIII):**

- Trajectory: show previous trajectory or skeleton; log for retry; user-facing error with retry on hard failure
- RAG: 503 if mock provider; rank gate may trigger LLM generation
- Resume: parse failure falls back to manual entry

---

## 9. Data Model (AI-Relevant Tables)

| Table / store | Purpose |
|---------------|---------|
| `career_trajectories` | Catalog documents + embeddings (pgvector) |
| `trajectory_path_options` | Generated path cards per job |
| `trajectory_stages`, `trajectory_milestones`, `trajectory_skills` | User’s selected trajectory |
| `trajectory_generation_jobs` | BullMQ job tracking |
| `trajectory_refinement_log` | Refinement history + cooldown |
| `legacy_trajectories` | Lifter impact paths |
| `in_app_notifications` | Trajectory update notifications |
| `role_*` / `skills` | Taxonomy for retrieval and profile fit |
| Redis (backend) | SSE pub/sub, skills search cache |
| Redis (AI) | RAG job state, Celery broker |

---

## 10. Gap Analysis & Recommended Next Steps

| Priority | Gap | Impact |
|----------|-----|--------|
| P1 | Persist AI `changeSummary` / `significant` from refine+drift; expose `thisMonthActions` on roadmap API | Adaptive “What Changed” + monthly focus |
| P1 | Implement Pulse stack (table, service, Pub/Sub, Home UI) | Core “AI enhances” differentiation missing |
| P2 | Implement 8-signal matching + Connect UI | Session discovery quality |
| P2 | Overnight BullMQ drift job calling `drift-regen` (AI contract ready) | Adaptive Type 3 |
| P3 | Align spec docs: trajectory AI lives in `apps/AI`, not Node Vertex | Onboarding new engineers |
| P3 | Uncomment skill progress UI on Rise | Feature completeness |

---

## 11. Related Documentation

| Document | Location |
|----------|----------|
| AI service README | `apps/AI/README.md` |
| Trajectory lexical retrieval | `apps/AI/docs/trajectory-lexical-retrieval.md` |
| Sprint 6 spec (planned features) | `specs/006-ai-payments-gamification/spec.md` |
| Sprint 6 implementation plan | `specs/006-ai-payments-gamification/plan.md` |
| Platform constitution (AI principles) | `.specify/memory/constitution.md` |
| Speckit runbook (AI section) | `SPECKIT_RUNBOOK.md` |

---

## Appendix A: Internal API Quick Reference

**Auth header:** `X-Internal-Api-Key: <LYFTRR_INTERNAL_API_KEY>`

```bash
# Generate path cards
curl -X POST http://127.0.0.1:8000/internal/trajectory/generate-paths \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $LYFTRR_INTERNAL_API_KEY" \
  -d '{"profile": {"currentRole": "Product Manager", "targetRole": "VP Product", ...}}'

# RAG query (public, no internal key)
curl -X POST http://127.0.0.1:8000/trajectories/rag \
  -H "Content-Type: application/json" \
  -d '{"question": "What skills do I need to become a VP Product?"}'
```

Full curl examples: `apps/AI/README.md`

---

*This inventory was produced via compound-engineering brainstorm workflow with codebase verification. For implementation planning of gaps, use `/ce-plan` against specific features (e.g., Pulse AI, matching).*
