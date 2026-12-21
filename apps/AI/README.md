# Lyftrr AI service (FastAPI)

Career trajectory **search**, **RAG** answers, **batch lookup**, and optional **background RAG jobs** (enqueue → poll → retry). Catalog rows also store **pgvector** embeddings (cosine / HNSW) — see [`docs/trajectory-lexical-retrieval.md`](docs/trajectory-lexical-retrieval.md) and `scripts/backfill_trajectory_embeddings.py`.

**Role taxonomy & product retrieval:** isolated career levels live in `taxonomy/v1/taxonomy.json` (or Postgres `role_*` tables via migration `006_role_taxonomy.sql`). The BFF path (`/internal/trajectory/generate-paths`) classifies movement, merges lexical + dense with RRF, and can LLM-generate catalog rows on miss — see [`docs/improvements.md`](../docs/improvements.md). Optional SPLADE sparse vectors need pgvector **0.7+** (`sparsevec` type + HNSW `sparsevec_cosine_ops`; migration `007_*`) and `SPLADE_ENABLED=1`.

| | |
|--|--|
| **Default base URL (local)** | `http://127.0.0.1:8000` |
| **Interactive docs** | [`/docs`](http://127.0.0.1:8000/docs) (Swagger UI), [`/redoc`](http://127.0.0.1:8000/redoc) |
| **OpenAPI JSON** | [`/openapi.json`](http://127.0.0.1:8000/openapi.json) |

Configure **`apps/AI/.env`** (see **`.env.example`**): `DATABASE_URL`, `LLM_CHAT_PROVIDER`, Vertex / vLLM / Ollama, embeddings, `CORS_ORIGINS`, and for **background RAG jobs** `REDIS_URL` / `CELERY_*` (see below).

**Docker Compose (AI + jobs + local DB, no Node build):** `backend` / `frontend` are behind profile `web` so they are not started unless you add `--profile web`. To bring up only Postgres, Redis, the API, and the Celery worker, run **from the repository root**:

```bash
docker compose -f infra/docker-compose.yml --profile ai-db --profile ai up -d --build postgres redis ai ai-celery
```

If your shell is in **`apps/AI`**, use the compose file path **`../../infra/docker-compose.yml`** (and **`../../infra/local-deploy.sh`** for the helper script).

Or use **`./infra/local-deploy.sh --postgres`** from the repo root (same service set; can also `--seed`).

---

## Endpoint overview

| Method | Path | Response model (Pydantic) |
|--------|------|-----------------------------|
| `GET` | `/health` | ad hoc dict |
| `GET` | `/trajectories/search` | `TrajectorySearchResponse` |
| `POST` | `/trajectories/batch` | `TrajectorySourcesResponse` |
| `POST` | `/trajectories/rag` | `TrajectoryRAGResponse` |
| `POST` | `/trajectories/rag/jobs` | `RAGJobEnqueueResponse` |
| `GET` | `/trajectories/rag/jobs/{job_id}` | `RAGJobStatusResponse` |
| `POST` | `/trajectories/rag/jobs/{job_id}/retry` | `RAGJobRetryResponse` |
| `GET` | `/trajectories/{trajectory_id}` | `TrajectoryDetailResponse` |
| `POST` | `/internal/trajectory/generate-paths` | `GeneratePathsResponse` (`paths` + `realityCheck`) |
| `POST` | `/internal/trajectory/summary` | `TrajectorySummaryResponse` (pre-select summary sections) |
| `POST` | `/internal/trajectory/generate-milestones` | ad hoc `{ stages, detailsCache }` |
| `POST` | `/internal/trajectory/enrich-derivations` | ad hoc `{ stages, detailsCache }` with milestone derivations |
| `POST` | `/internal/trajectory/refine` | ad hoc `{ stages, detailsCache }` (same as generate-milestones) |
| `POST` | `/internal/baseline/generate-anchors` | BARS anchor ladder for one skill |
| `POST` | `/internal/baseline/plan-session` | Ordered baseline questionnaire plan |
| `POST` | `/internal/baseline/score-answer` | Map anchor choice to proficiency |

**Internal routes** (`/internal/trajectory/*`) require header **`X-Internal-Api-Key`** and are documented in full below. They are for the Node BFF/worker only — not for browsers.

Field-level Pydantic models for **public** `/trajectories/*` live in **`app/schemas.py`**. Internal request models live in **`app/routers/internal_trajectory.py`**. Examples below are **illustrative** (your DB and LLM output will vary).

For local curl examples against internal routes:

```bash
export BASE=http://127.0.0.1:8000
export KEY='your-lyftrr-internal-api-key'   # LYFTRR_INTERNAL_API_KEY in apps/AI/.env
```

---

## `GET /health`

Liveness check (no DB dependency).

**200 — response body**

```json
{
  "status": "ok",
  "service": "lyftrr-ai"
}
```

```bash
curl -s http://127.0.0.1:8000/health | jq .
```

---

## `GET /trajectories/search`

Lexical / fuzzy search over the trajectory catalog.

**Architecture (indexing, SQL, caps, RAG relationship):** see [`docs/trajectory-lexical-retrieval.md`](docs/trajectory-lexical-retrieval.md).

**Product path retrieval (`POST /internal/trajectory/generate-paths`) differs from this endpoint:** the BFF resolves profile roles through the **role taxonomy**, classifies movement (vertical / horizontal / lateral), filters candidates, and merges **lexical + dense (+ optional SPLADE)** ranked lists with **RRF**. This public search endpoint applies filters directly against catalog columns (`transition_type`, etc.) and does not run movement classification or hybrid RRF.

**Query parameters** (all optional except using at least `q` for meaningful results):

| Parameter | Type | Default | Notes |
|-----------|------|---------|--------|
| `q` | string | — | Free-text query; **`augment_query_for_retrieval`** expands aliases via role taxonomy when tokens match known levels |
| `industry` | string | — | Case-insensitive substring (`ILIKE '%value%'`) |
| `transition_type` | string | — | Exact match on catalog column: `vertical_growth`, `horizontal_pivot`, `ic_to_management`, `company_type_switch` |
| `career_stage` | string | — | Exact match on catalog column |
| `tags` | string[] | — | Repeat query param per tag; row must contain all listed tags |
| `limit` | int | 20 | 1–50 |

**200 — `TrajectorySearchResponse`**

```json
{
  "query": "engineering manager",
  "count": 1,
  "results": [
    {
      "trajectory_id": "traj_eng_senior_swe_to_engineering_manager",
      "title": "Senior Software Engineer to Engineering Manager",
      "subtitle": "A 2-4 year transition from individual contributor to people leader",
      "start_title": "Senior Software Engineer",
      "target_title": "Engineering Manager",
      "alternate_titles": {
        "start": ["Tech Lead (IC)", "SDE-2"],
        "target": ["EM", "Software Development Manager"]
      },
      "industry": "Information Technology",
      "function": "Engineering",
      "transition_type": "ic_to_management",
      "career_stage": "mid_career",
      "tags": ["management-track", "people-leadership"],
      "rank": 90.0,
      "document": {
        "trajectory_id": "traj_eng_senior_swe_to_engineering_manager",
        "version": "2.0",
        "title": "Senior Software Engineer to Engineering Manager",
        "stages": [],
        "start_role": {},
        "target_role": {}
      }
    }
  ]
}
```

`document` is the full catalog JSON object (large). **`rank`** is the fused retrieval score used for ordering (0–100 scale from FTS + fuzzy re-rank).

**`TrajectorySearchItem`** (each entry in `results[]`):

| Field | Type | Notes |
|-------|------|--------|
| `trajectory_id` | string | Primary key |
| `title` | string | Display title |
| `subtitle` | string \| null | Short description |
| `start_title` | string \| null | Start role title |
| `target_title` | string \| null | Target role title |
| `alternate_titles` | object | `{ start: string[], target: string[] }` alias arrays |
| `industry` | string \| null | |
| `function` | string \| null | |
| `transition_type` | string \| null | Catalog transition label |
| `career_stage` | string \| null | |
| `tags` | string[] | |
| `rank` | float | Retrieval score for ordering |
| `document` | object | Full catalog JSON (same as `GET /trajectories/{id}`) |

```bash
curl -s "http://127.0.0.1:8000/trajectories/search?q=engineering%20manager&limit=2" | jq .
```

Filters (optional): `industry`, `transition_type`, `career_stage`, `tags` (repeat parameter for each tag value). **`industry`** uses case-insensitive substring matching (`ILIKE '%value%'`), so onboarding values such as `Technology` match catalog rows labeled `Information Technology`.

```bash
curl -sG "http://127.0.0.1:8000/trajectories/search" \
  --data-urlencode "q=product manager" \
  --data-urlencode "industry=fintech" \
  --data-urlencode "limit=5" \
  --data-urlencode "tags=management-track" \
  --data-urlencode "tags=leadership" | jq .
```

---

## `POST /trajectories/batch`

Fetch **full** trajectory rows by primary key (same shape as legacy RAG `sources`).

**Request body — `TrajectoryBatchRequest`**

```json
{
  "trajectory_ids": [
    "traj_eng_senior_swe_to_engineering_manager",
    "traj_another_id"
  ]
}
```

**200 — `TrajectorySourcesResponse`**

```json
{
  "retrieval_count": 1,
  "sources": [
    {
      "trajectory_id": "traj_eng_senior_swe_to_engineering_manager",
      "title": "Senior Software Engineer to Engineering Manager",
      "subtitle": "…",
      "start_title": "Senior Software Engineer",
      "target_title": "Engineering Manager",
      "alternate_titles": { "start": [], "target": [] },
      "industry": "Information Technology",
      "function": "Engineering",
      "transition_type": "ic_to_management",
      "career_stage": "mid_career",
      "tags": [],
      "rank": 100.0,
      "document": { "version": "2.0", "stages": [] }
    }
  ]
}
```

Unknown IDs are **omitted**; `retrieval_count` is the number of rows returned.

**422** — empty `trajectory_ids`, more than 50 ids, or validation failure.

```bash
curl -s -X POST http://127.0.0.1:8000/trajectories/batch \
  -H "Content-Type: application/json" \
  -d '{"trajectory_ids":["traj_eng_senior_swe_to_engineering_manager"]}' | jq .
```

---

## `POST /trajectories/rag`

Synchronous RAG: retrieve → optional generated trajectory row → LLM answer in **one** request.

Retrieval uses the same lexical pipeline as `/search` (including taxonomy alias expansion on `q`); see [`docs/trajectory-lexical-retrieval.md`](docs/trajectory-lexical-retrieval.md). RAG does **not** use BFF hybrid RRF or movement classification — only the lexical (+ optional generate-on-miss) path.

**Request body — `TrajectoryRAGRequest`**

| Field | Type | Default | Notes |
|-------|------|---------|--------|
| `q` | string | **required** | User question |
| `limit` | int | 8 | Paths used as context (1–20) |
| `context_format` | `"toon"` \| `"plain"` | `toon` | How context is serialized for the LLM |
| `brief_answer` | bool | false | Shorter answer (fewer output tokens) |
| `include_token_stats` | bool | false | Adds `token_stats` when TOON metrics run |
| `min_rank` | float \| null | env | Drop weak retrieval; optional generate |
| `full_documents_in_context` | bool | false | Full catalog JSON in prompt (expensive) |
| `industry`, `transition_type`, `career_stage`, `tags` | optional | | Same filters as `/search` |

**200 — `TrajectoryRAGResponse`**

```json
{
  "query": "How can I grow from technical lead to engineering manager",
  "answer": "Based on the career paths in context, …",
  "model": "gemini-2.5-flash",
  "retrieval_count": 1,
  "trajectories": [
    {
      "trajectory_id": "traj_eng_senior_swe_to_engineering_manager",
      "is_generated": false,
      "score": 0.9
    }
  ],
  "context_format": "toon",
  "token_stats": null
}
```

With **`"include_token_stats": true`** and TOON context, `token_stats` may look like:

```json
{
  "token_encoding": "o200k_base",
  "json_tokens": 4162,
  "toon_tokens": 3170,
  "tokens_saved": 992,
  "savings_percent": 23.8347,
  "compact_json_characters": 14233,
  "toon_characters": 14711
}
```

**Common errors**

| HTTP | When |
|------|------|
| 503 | `LLM_CHAT_PROVIDER=mock` — RAG needs a real chat backend |
| 502 | LLM or generation HTTP / validation failure |

```bash
curl -s -X POST http://127.0.0.1:8000/trajectories/rag \
  -H "Content-Type: application/json" \
  -d '{"q":"How can I grow from technical lead to engineering manager","limit":1}' | jq .
```

---

## `POST /trajectories/rag/jobs`

Enqueue the **same** pipeline as `/rag` asynchronously. Requires **Redis** (job state) and a **Celery worker** process; see **`.env.example`** and Compose services **`redis`** and **`ai-celery`**.

**Request body** — identical to **`TrajectoryRAGRequest`** (see above).

**200 — `RAGJobEnqueueResponse`**

```json
{
  "job_id": "ragjob_a1b2c3d4e5f678901234",
  "status": "queued"
}
```

```bash
JOB=$(curl -s -X POST http://127.0.0.1:8000/trajectories/rag/jobs \
  -H "Content-Type: application/json" \
  -d '{"q":"Your question","limit":1}' | jq -r .job_id)
```

---

## `GET /trajectories/rag/jobs/{job_id}`

Poll job state until **`completed`** or **`failed`**.

**200 — `RAGJobStatusResponse`**

While running (`queued` or `processing`):

```json
{
  "job_id": "ragjob_a1b2c3d4e5f678901234",
  "status": "processing",
  "progress_percent": 68,
  "message": "Generating answer with language model",
  "retry_count": 0,
  "result": null,
  "error": null,
  "created_at": "2026-04-28T12:00:00.000Z",
  "updated_at": "2026-04-28T12:00:15.000Z"
}
```

On success (`completed`), **`result`** is a full **`TrajectoryRAGResponse`** (same shape as sync `/rag`):

```json
{
  "job_id": "ragjob_a1b2c3d4e5f678901234",
  "status": "completed",
  "progress_percent": 100,
  "message": "Completed",
  "retry_count": 0,
  "result": {
    "query": "Your question",
    "answer": "…",
    "model": "gemini-2.5-flash",
    "retrieval_count": 1,
    "trajectories": [
      { "trajectory_id": "traj_…", "is_generated": false, "score": 0.9 }
    ],
    "context_format": "toon",
    "token_stats": null
  },
  "error": null,
  "created_at": "2026-04-28T12:00:00.000Z",
  "updated_at": "2026-04-28T12:00:20.000Z"
}
```

On failure (`failed`):

```json
{
  "job_id": "ragjob_a1b2c3d4e5f678901234",
  "status": "failed",
  "progress_percent": 40,
  "message": "Failed",
  "retry_count": 0,
  "result": null,
  "error": "Could not reach LLM for trajectory generation (vertex): …",
  "created_at": "2026-04-28T12:00:00.000Z",
  "updated_at": "2026-04-28T12:00:10.000Z"
}
```

**404** — unknown `job_id`.

**Note:** Job state is stored in **Redis**; execution runs in **Celery worker** processes. Configure `REDIS_URL` and broker/backend env vars (see `.env.example`). With Compose profile `ai`, start **`redis`**, **`ai`**, and **`ai-celery`**.

```bash
curl -s "http://127.0.0.1:8000/trajectories/rag/jobs/$JOB" | jq .
```

---

## `POST /trajectories/rag/jobs/{job_id}/retry`

Re-run a **failed** job with the **stored** request (same `job_id`). **`retry_count`** increments.

**200 — `RAGJobRetryResponse`**

```json
{
  "job_id": "ragjob_a1b2c3d4e5f678901234",
  "status": "queued",
  "retry_count": 1
}
```

| HTTP | Meaning |
|------|---------|
| 404 | Job not found |
| 400 | No stored request (legacy job) |
| 409 | Not `failed` (e.g. still `processing`, or already `completed`) |

```bash
curl -s -X POST "http://127.0.0.1:8000/trajectories/rag/jobs/$JOB/retry" | jq .
```

---

## `GET /trajectories/{trajectory_id}`

Return one catalog row: **metadata columns are also inside `document` JSON**; this endpoint returns **`trajectory_id` + `document`**.

**200 — `TrajectoryDetailResponse`**

```json
{
  "trajectory_id": "traj_eng_senior_swe_to_engineering_manager",
  "document": {
    "version": "2.0",
    "title": "Senior Software Engineer to Engineering Manager",
    "subtitle": "…",
    "stages": [],
    "start_role": {},
    "target_role": {},
    "trajectory_id": "traj_eng_senior_swe_to_engineering_manager"
  }
}
```

**404** — `{"detail":"Trajectory not found"}`

```bash
curl -s http://127.0.0.1:8000/trajectories/traj_eng_senior_swe_to_engineering_manager | jq .
```

---

## Internal routes (`/internal/trajectory/*`)

Node BFF / worker only. Every request requires:

| Header | Value |
|--------|--------|
| `Content-Type` | `application/json` |
| `X-Internal-Api-Key` | Must equal **`LYFTRR_INTERNAL_API_KEY`** in `apps/AI/.env` (same value as **`AI_INTERNAL_API_KEY`** in `apps/backend/.env`) |

Optional: **`X-Correlation-Id`** for log correlation with the Node worker.

**Endpoints**

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/internal/trajectory/generate-paths` | 3–4 path cards + Gap 4/13 `realityCheck` |
| `POST` | `/internal/trajectory/summary` | Pre-select summary (outlook, commitment, skills, things to know) |
| `POST` | `/internal/trajectory/generate-milestones` | Full roadmap from catalog id |
| `POST` | `/internal/trajectory/refine` | In-place roadmap adjustment |
| `POST` | `/internal/trajectory/curate-focus` | Exactly 3 ranked focus actions only |
| `POST` | `/internal/trajectory/scoped-recalc` | Recalculate one stage after an event |
| `POST` | `/internal/trajectory/drift-regen` | Full regen with drift metadata |

---

## Internal baseline routes (`/internal/baseline/*`)

Adaptive BARS questionnaire support for the Node BFF. Same auth as trajectory internal routes (`X-Internal-Api-Key` = `LYFTRR_INTERNAL_API_KEY`).

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/internal/baseline/generate-anchors` | Generate or return cached BARS anchors for one skill |
| `POST` | `/internal/baseline/plan-session` | Order skills to assess (skip known, core-first) |
| `POST` | `/internal/baseline/score-answer` | Map anchor selection to proficiency 0–3 |

Request/response bodies use **camelCase** field names (`skillKey`, `domainTrack`, `expectedSkills`, …).

**Environment (see `.env.example`)**

| Variable | Purpose |
|----------|---------|
| `WEB_SEARCH_ENABLED` | Shared web search for BARS + grounded salaries (**default: `true`**) |
| `WEB_SEARCH_PROVIDER` | `duckduckgo` (default, no quota) or `searxng` (self-hosted unlimited) |
| `SEARXNG_BASE_URL` | Self-hosted SearXNG instance (e.g. `http://127.0.0.1:8080`) when provider is `searxng` |
| `BARS_ANCHOR_CACHE_TTL_SECONDS` | Redis TTL for cached anchor ladders (default 30 days) |
| `BARS_TAXONOMY_VERSION` | Cache key version prefix (default `v1`) |
| `TRAJECTORY_GROUNDED_SALARY_ENABLED` | Catalog LLM fallback uses web search for salary tiers (**default: `true`**) |
| `TRAJECTORY_DETAILED_STAGE_COUNT` | Stage-detail split: stages 1..N get full LLM derivation, stages > N are light — single-sentence actions, empty description, zero LLM calls (default `2`; `99` = all detailed, the rollback value). Must be set on **both** `lyftrr-ai` and `lyftrr-ai-celery` (and their `-staging` twins) |
| `TRAJECTORY_REFINE_ACTION_AUTHORING_ENABLED` | Author action rows for stages a Riser adds through Edit Roadmap, so a custom stage renders verb-first rows with 2-4 detail bullets and an `Outcome:` line instead of two placeholder strings (default `false`). Rollback is the flag, not a redeploy. Must be set on **both** `lyftrr-ai` and `lyftrr-ai-celery` (and their `-staging` twins) |
| `LLM_MAX_SCHEMA_REFLECT` | Extra regenerations after schema validation failure before hard fallback (default `2`) |
| `LLM_TRACING_ENABLED` | Enable Langfuse (+ Vertex OTEL when `LLM_CHAT_PROVIDER=vertex`) — default `false` |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` / `LANGFUSE_BASE_URL` | Langfuse project credentials when tracing is enabled |

**LLM schema reflection + observability**

- `app/services/llm_schema_reflect.py` — shared validate → rule-based error feedback → regenerate helper (same pattern as BARS `anchor_generator`). Call sites (focus / change summary / drift) should use this before deterministic/catalog fallback.
- `app/llm/tracing.py` — wraps `get_chat_provider()` with Langfuse generations when tracing is enabled; bootstraps Google GenAI OpenInference instrumentation for Vertex at app startup.

**Scripts**

```bash
# From apps/AI with .env configured
python scripts/spike_web_search.py
python scripts/smoke_grounded_pipeline.py
```

When `TRAJECTORY_GROUNDED_SALARY_ENABLED=true`, catalog generation in `trajectory_catalog_fallback` calls web search + LLM extract before merging salary tiers into the generated document. On failure it falls back to the non-grounded generator.

---

## `POST /internal/trajectory/enrich-derivations`

Derive milestone skill outcomes and tag `recommendedActions` with taxonomy keys (catalog ingest / cache warm). Same auth as other internal routes.

**Stage skills:** when a matching catalog stage exists for `stages[].number`, its `skills_to_acquire` drive derivation. Payload `skills` (with resolvable names like `"System Design"`) are used only when the catalog stage is missing. Catalog soft-skill labels that are not in the skills taxonomy (e.g. `"Effective 1:1 Conversations"`) yield `derivationStatus: "pending_derivation"` — use taxonomy-resolvable skills in smoke tests.

```bash
curl -s -X POST "$BASE/internal/trajectory/enrich-derivations" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "catalogTrajectoryId": "traj_smoke_enrich",
    "stages": [{
      "number": 1,
      "name": "Foundation",
      "milestones": [{
        "name": "Lead a cross-team RFC",
        "recommendedActions": ["Draft RFC", "Facilitate design review"]
      }],
      "skills": [{ "name": "System Design" }]
    }],
    "detailsCache": {}
  }' | jq .
```

Look for `milestones[].skillsToDevelop`, `taggedActivities`, and `derivationStatus: "derived"`.

| HTTP | Meaning (all internal routes) |
|------|-------------------------------|
| `401` | Missing or wrong `X-Internal-Api-Key` |
| `503` | `LYFTRR_INTERNAL_API_KEY` unset on the AI service |

**Request body casing**

- `profile` fields use **snake_case** (`current_role`, `target_role`, …).
- Top-level BFF fields accept **camelCase** via Pydantic aliases:

| camelCase (client) | Used on |
|--------------------|---------|
| `catalogTrajectoryId` | generate-milestones, drift-regen |
| `refinementRequest`, `currentTrajectory` | refine |
| `detailsCache` | curate-focus |
| `currentStageNumber`, `trajectoryProgressPct`, `sessionsCount`, `estCompletionMonths` | curate-focus `pace` |
| `stageNumber`, `stageName` | scoped-recalc `scope` |
| `eventContext`, `milestoneName`, `skillName`, `sessionId` | scoped-recalc |
| `detailsCachePatch` | scoped-recalc response |
| `driftContext`, `sinceGeneratedAt`, `sessionsSinceLastRun`, `milestonesCompleted`, `skillsAcquired`, `stageDeltas`, `trajectoryProgressPct` | drift-regen |

**Focus action curation** (generate-milestones, refine, curate-focus, scoped-recalc, drift-regen) — LYFTR-47

`detailsCache.thisWeekActions` and `thisMonthActions` are always **exactly 3** identical items: `{ action, stageName, stageNumber }` (action text max **200** chars). Responses also include `focusSource`: `llm` | `deterministic_fallback`.

Path (LLM-first when chat provider is not `mock`):

1. Build top-12 open-milestone candidates (deterministic scorer: stage proximity, in-progress, pace / sessions / est completion).
2. LLM picks/rewrites exactly 3 via `complete_with_schema_reflection` (candidate-id constrained).
3. On reflect exhaustion / provider unavailable → deterministic ranker.
4. Dual-write week + month actions.

Pass milestone `status` on `stages[].milestones[]` when the Node worker has progress data. Omit `pace.currentStageNumber` to let AI infer the active stage from open milestones.

**What Changed** (`changeSummary` on refine + drift-regen)

AI-owned grounded summary: structural fact extract → LLM phrase → drop bullets whose `factIds` are missing → template fallback after reflection. Empty `changeSummary` only when `significant=false` (no structural delta). Backend persist of these lines is a follow-up.

**Structured errors** (scoped-recalc, drift-regen)

Fatal errors return **422** (or **404** for missing catalog). Transient LLM/provider failures return **503** with `retryable: true`. Overnight drift callers: treat **catalog fallback as success**; retry only on `503 LLM_UNAVAILABLE`.

| `errorCode` | HTTP | `retryable` | When |
|-------------|------|-------------|------|
| `INVALID_SCOPE` | 422 | false | scoped-recalc: no stage matched `scope` |
| `TRAJECTORY_EMPTY` | 422 | false | scoped-recalc / drift-regen: `currentTrajectory.stages` missing/empty |
| `INVALID_CATALOG_ID` | 422 | false | drift-regen: empty `catalogTrajectoryId` |
| `CATALOG_NOT_FOUND` | 404 | false | drift-regen: unknown catalog id |
| `LLM_UNAVAILABLE` | 503 | true | LLM timeout/rate-limit after retries |

Envelope:

```json
{
  "detail": {
    "errorCode": "INVALID_SCOPE",
    "retryable": false,
    "message": "No stage matched the provided scope"
  }
}
```

---

## `POST /internal/trajectory/generate-paths`

Return **3–4 path cards** for onboarding / trajectory selection UI, plus a Gap 4/13 **`realityCheck`** object (aspiration realism scorer). Retrieval pipeline:

1. Resolve `profile.current_role` / `profile.target_role` via role taxonomy (**alias match**, plus **skill-based disambiguation** when `ROLE_RESOLUTION_USE_SKILLS=true` and profile skills are present — see `role_level_skills` / migration `008_*`).
2. Classify movement → infer `transition_type` filter for catalog candidates.
3. Lexical search (`fetch_trajectory_search`) + optional dense ANN + optional SPLADE sparse leg.
4. **RRF merge** (`RETRIEVAL_RRF_K`, per-leg weights) → re-rank with profile-aware scoring.
5. **Retrieval gate**: if retrieval is empty, target role is unknown in taxonomy, or top hit is below **`TRAJECTORY_BFF_MIN_RANK`** / **`TRAJECTORY_BFF_MIN_PROFILE_FIT`**, optional LLM catalog fallback (`TRAJECTORY_BFF_LLM_FALLBACK`).
6. **Aspiration realism** (`app/services/aspiration_realism.py`): score the stated goal vs taxonomy distance + catalog typical timelines; suggest near-term targets. Always returned; UI should gate on `requiresRealityCheck`.

Returns up to **`MAX_PATH_CARDS` (4)** items; the top hit has **`isBestMatch: true`**.

**Request body**

| Field | Type | Required | Notes |
|-------|------|----------|--------|
| `profile` | object | yes | See **`ProfileSnapshot`** below |

**`ProfileSnapshot`** (all fields optional except typical product usage of roles):

| Field | Type | Default | Notes |
|-------|------|---------|--------|
| `current_role` | string | `""` | Resolved through taxonomy aliases (e.g. `SDE-1` → IC level) |
| `target_role` | string | `""` | Target role title |
| `years_experience` | int | `0` | Used in profile scoring |
| `skills` | string[] | `[]` | Drives `skillGapCount` on path cards |
| `industry` | string | `""` | Substring match on catalog `industry` |
| `career_ambition` | string \| null | null | Included in search query shaping; also used for conflicting-goals edge tag |
| `target_timeline` | string \| null | null | Parsed for realism scoring (e.g. `"2 years"`, `"18 months"`) |

**200 — response body** (`GeneratePathsResponse`)

```json
{
  "paths": [
    {
      "pathName": "Senior Software Engineer to Staff Engineer",
      "matchScorePct": 100,
      "isBestMatch": true,
      "roiIndicator": "2.3x",
      "salaryLpa": "28-50",
      "timelineLabel": "3-5 years",
      "skillGapCount": 5,
      "effortLevel": "high",
      "whyThisPath": "A 3-5 year deep technical leadership journey in technology",
      "isSelected": false,
      "catalogTrajectoryId": "traj_eng_senior_swe_to_staff_engineer"
    }
  ],
  "realityCheck": {
    "aspirationRealismScore": 18,
    "requiresRealityCheck": true,
    "edgeScenario": "unrealistic_timeline",
    "headline": "Your goal is ambitious, here's what the data says",
    "goalSummary": "Junior Developer (1 yr) → CEO in 2 years",
    "selectedTimelineLabel": "2 years",
    "typicalTimelineLabel": "10-15 years",
    "typicalTimelineCaption": "for the transition among comparable profiles",
    "achievedInTimelinePctLabel": "2-3%",
    "achievedInTimelineCaption": "grounded estimate from comparable catalog timelines",
    "realisticNearestStep": "Senior Software Engineer",
    "realisticNearestStepCaption": "achievable in 2-3 years from your current level",
    "suggestedNearTermTargets": [
      {
        "title": "Senior Software Engineer",
        "timelineLabel": "2-3 years",
        "catalogTrajectoryId": null,
        "rationale": "Closest grounded step within your stated timeline"
      }
    ],
    "signals": {
      "levelDistance": 6,
      "movement": "unknown",
      "statedTimelineMonths": 24,
      "catalogTypicalMonthsMin": 120,
      "catalogTypicalMonthsMax": 180,
      "domainSwitch": false
    }
  }
}
```

**Path card fields**

| Field | Type | Notes |
|-------|------|--------|
| `pathName` | string | Display title (≤120 chars) |
| `matchScorePct` | int | 0–100 profile-aware match score |
| `isBestMatch` | bool | `true` for the top-ranked card only |
| `roiIndicator` | string | From catalog `roi_summary.salary_growth_multiplier`, e.g. `"2.3x"`, or `"—"` |
| `salaryLpa` | string | LPA range string derived from catalog salary tiers |
| `timelineLabel` | string | Human-readable duration, e.g. `"3-5 years"` |
| `skillGapCount` | int | Estimated missing target-role skills vs `profile.skills` |
| `effortLevel` | string | `"low"` \| `"medium"` \| `"high"` \| `"very_high"` (from catalog `difficulty`) |
| `whyThisPath` | string | Subtitle or generated rationale |
| `isSelected` | bool | Always `false` from AI (UI sets on selection) |
| `catalogTrajectoryId` | string | `career_trajectories.trajectory_id` — pass to **generate-milestones** |

When the catalog is empty/unreadable, stub cards may omit **`catalogTrajectoryId`**.

**`realityCheck` fields**

| Field | Type | Notes |
|-------|------|--------|
| `aspirationRealismScore` | int | 0–100 catalog/taxonomy-grounded score |
| `requiresRealityCheck` | bool | `true` when score &lt; `ASPIRATION_REALISM_TRIGGER_SCORE` (default 40) |
| `edgeScenario` | string \| null | One of 7 Blueprint cases (see below), or `null` |
| `headline` / `goalSummary` | string | Deterministic copy for Reality Check UI |
| `selectedTimelineLabel` | string | Echo of `profile.target_timeline` (or `"Not specified"`) |
| `typicalTimelineLabel` | string | Catalog `total_duration_months_*` or taxonomy estimate |
| `achievedInTimelinePctLabel` | string | Banded estimate (`"2-3%"`, `"5-10%"`, …) from stated vs typical months |
| `realisticNearestStep` | string | First `suggestedNearTermTargets[].title` |
| `suggestedNearTermTargets` | array | Up to 3 nearer roles (`title`, `timelineLabel`, optional `catalogTrajectoryId`, `rationale`) |
| `signals` | object | Debug/product signals: `levelDistance`, `movement`, months, `domainSwitch` |

**`edgeScenario` values:** `unrealistic_timeline` \| `unrealistic_domain_switch` \| `reverse_transition` \| `declining_ai_disrupted_field` \| `conflicting_goals` \| `non_standard_target_role` \| `skills_without_credentials`

**Realism env (product config)**

| Variable | Default | Purpose |
|----------|---------|---------|
| `ASPIRATION_REALISM_TRIGGER_SCORE` | `40` | Score below this sets `requiresRealityCheck` |
| `ASPIRATION_REALISM_MAX_LEVELS_PER_YEAR` | `1.0` | Pace budget for level-distance scoring |
| `ASPIRATION_REALISM_DOMAIN_SWITCH_MIN_YEARS` | `3` | Min stated years before a domain switch is treated as realistic |

Reframing UX (proceed options / modal) is **not** produced by this endpoint.

```bash
curl -s -X POST "$BASE/internal/trajectory/generate-paths" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "profile": {
      "current_role": "Junior Developer",
      "target_role": "CEO",
      "years_experience": 1,
      "skills": ["JavaScript"],
      "industry": "Technology",
      "target_timeline": "2 years"
    }
  }' | jq '{paths: [.paths[].pathName], realityCheck}'
```

---

## `POST /internal/trajectory/summary`

Project the **pre-select Trajectory Summary** sections from a catalog document (no LLM). Use with `catalogTrajectoryId` from a path card **before** “Proceed” — separate from Gap 4 `realityCheck`.

**Request body**

| Field | Type | Required | Notes |
|-------|------|----------|--------|
| `catalogTrajectoryId` | string | yes | Catalog primary key |
| `profile` | object | no | Optional `ProfileSnapshot` (current role label override) |

**200 — `TrajectorySummaryResponse`**

| Top-level field | UI section | Catalog sources |
|-----------------|------------|-----------------|
| `header` | Title / meta strip | `title`, `subtitle`, `transition_type`, `difficulty`, duration months, provenance |
| `careerOutlook` | Career Outlook & Earning Value | `start_role` + `stages[]` salary / duration / milestones |
| `commitment` | Commitment Required | duration months + skill `time_investment_hours` heuristics (no invented cohort %) |
| `skillsYouWillBuild` | Skills you will build | `stages[].skills_to_acquire` (fallback target `key_skills`) |
| `thingsToKnow` | Things to know + AI Impact | `not_right_for`, `success_factors`, `future_proofing.ai_impact_on_trajectory` |
| `decisionPoints` | Decision Point card | `branching.decision_points` |

**Commitment heuristics**

| Field | Rule |
|-------|------|
| `learningInvestmentLabel` | Paid skill hours when flagged; else total hours → bands `2-5K` / `5-10K` / `10-20K` (`learningInvestmentSource`: `catalog` \| `heuristic`) |
| `weeklyEffortLabel` | `total_hours / (mid_months × 4.3)` → `4-6` / `6-8` / `8-12` / `10-15` hrs a week |
| `successRateLabel` | Qualitative from `typical_timeline_deviation` — **never** a fake numeric success % |

**404** — `{"detail":"Catalog trajectory not found"}`.

```bash
curl -s -X POST "$BASE/internal/trajectory/summary" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "catalogTrajectoryId": "traj_eng_senior_swe_to_staff_engineer",
    "profile": {
      "current_role": "Senior Software Engineer",
      "target_role": "Staff Engineer",
      "years_experience": 5
    }
  }' | jq '{header, commitment, skillsYouWillBuild: .skillsYouWillBuild[:3], thingsToKnow}'
```

---

## `POST /internal/trajectory/generate-milestones`

Map a selected catalog trajectory into the **roadmap UI shape** (`stages` + `detailsCache`). Does not call the LLM. Applies **focus action curation** so `detailsCache.thisWeekActions` always contains exactly **3** ranked items.

**Request body**

| Field | Type | Required | Notes |
|-------|------|----------|--------|
| `catalogTrajectoryId` | string | yes | Primary key from path card or `GET /trajectories/search` |
| `profile` | object | yes | Same **`ProfileSnapshot`** as generate-paths (drives skill gaps / this-week actions) |

**200 — response body**

```json
{
  "stages": [
    {
      "number": 1,
      "name": "Own a Domain and Build Technical Depth",
      "timelineLabel": "12–18 months",
      "milestones": [
        {
          "sortOrder": 1,
          "name": "Author and drive adoption of at least 2 technical design documents (RFCs)...",
          "description": "Published RFCs with review comments and implementation links",
          "rationale": "Become the recognized technical authority in one specific domain...",
          "recommendedActions": [
            "Complete Designing Data-Intensive Applications...",
            "Write one RFC per quarter for your team..."
          ],
          "careerValueInr": 220000
        }
      ],
      "skills": [{ "name": "Distributed Systems Design" }]
    }
  ],
  "detailsCache": {
    "skillGaps": [{ "name": "System Design", "criticality": "critical" }],
    "yearByYear": [{ "label": "Stage 1", "salaryLpa": "22-28", "growthPct": 15 }],
    "skillProgress": [{ "skill": "Distributed Systems Design", "acquiredPct": 42, "etaLabel": "~4 months" }],
    "thisWeekActions": [
      { "action": "Write one RFC per quarter for your team...", "stageName": "Own a Domain and Build Technical Depth", "stageNumber": 1 },
      { "action": "Complete Designing Data-Intensive Applications...", "stageName": "Own a Domain and Build Technical Depth", "stageNumber": 1 },
      { "action": "Discuss next steps toward Staff Engineer with your manager", "stageName": "Own a Domain and Build Technical Depth", "stageNumber": 1 }
    ]
  }
}
```

**`stages[]`**

| Field | Type | Notes |
|-------|------|--------|
| `number` | int | Stage order (from catalog `stage_number`) |
| `name` | string | Stage title |
| `timelineLabel` | string | Duration label, e.g. `"12–18 months"` |
| `milestones` | array | Up to 8 milestone objects per stage |
| `skills` | array | `{ "name": string }` items to acquire in this stage |

**`milestones[]`**

| Field | Type | Notes |
|-------|------|--------|
| `sortOrder` | int | 1-based order within the stage |
| `name` | string | Milestone title |
| `description` | string | Evidence / detail text |
| `rationale` | string | Stage objective excerpt |
| `recommendedActions` | string[] | Action hints from catalog `skills_to_acquire` |
| `careerValueInr` | int | INR career-value estimate from salary tier medians |

**`detailsCache`**

| Field | Type | Notes |
|-------|------|--------|
| `skillGaps` | array | Target-role skills missing from `profile.skills`; `{ name, criticality }` where criticality is `"critical"` \| `"important"` |
| `yearByYear` | array | `{ label, salaryLpa, growthPct }` salary progression rows |
| `skillProgress` | array | `{ skill, acquiredPct, etaLabel }` progress hints |
| `thisWeekActions` | array | Exactly **3** curated `{ action, stageName, stageNumber }` focus actions ranked from open milestones and pace context |

**404** — `{"detail":"Catalog trajectory not found"}` when `catalogTrajectoryId` is unknown.

**422** — invalid body (missing `catalogTrajectoryId`).

```bash
curl -s -X POST "$BASE/internal/trajectory/generate-milestones" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "catalogTrajectoryId": "traj_eng_senior_swe_to_staff_engineer",
    "profile": {
      "current_role": "SDE-1",
      "target_role": "Staff Engineer",
      "years_experience": 2,
      "skills": ["Python"],
      "industry": "Technology"
    }
  }' | jq .
```

---

## `POST /internal/trajectory/refine`

Deterministic reorder/timeline/skill-priority edits, then LLM enrichment (with offline fallback) for **new stages** and **free-text** requests. **Does not** generate new path cards. Response shape matches **generate-milestones**, including exactly **3** re-curated `thisWeekActions` after enrichment.

**Request body**

| Field | Type | Required | Notes |
|-------|------|----------|--------|
| `profile` | object | yes | Same **`ProfileSnapshot`** (logged; refinement is driven by other fields) |
| `refinementRequest` | object | yes | Constraints to apply (all sub-fields optional) |
| `currentTrajectory` | object | yes | Prior generate-milestones output (at minimum `stages`; usually includes `detailsCache`) |

**`refinementRequest`**

| Field | Type | Effect |
|-------|------|--------|
| `freeTextRequest` | string | Interprets intent: adds milestones/skills to relevant stage(s), may update `skillGaps`, then re-curates exactly **3** focus actions |
| `timelineMonths` | int | Rewrites each stage `timelineLabel` to equal blocks totaling ~N months |
| `stageOrder` | string[] | Reorders `stages` by matching `name` (case-insensitive) |
| `skillPriorities` | array | `{ skill, priority }` — skills with `priority: "priority"` sort first within each stage |

**200 — response body**

Same shape as **generate-milestones**: `{ "stages": [...], "detailsCache": {...} }`.

```json
{
  "stages": [
    {
      "number": 1,
      "name": "Foundation",
      "timelineLabel": "~6 mo blocks (~18 mo total)",
      "milestones": [],
      "skills": [{ "name": "Communication" }]
    }
  ],
  "detailsCache": {
    "skillGaps": [],
    "yearByYear": [],
    "skillProgress": [],
    "thisWeekActions": [
      { "action": "Prioritize stakeholder communication this month", "stageName": "Foundation", "stageNumber": 1 },
      { "action": "Block focus time for your top milestone in Foundation", "stageName": "Foundation", "stageNumber": 1 },
      { "action": "Discuss next steps toward Engineering Manager with your manager", "stageName": "Foundation", "stageNumber": 1 }
    ]
  }
}
```

**422** — invalid body shape.

```bash
curl -s -X POST "$BASE/internal/trajectory/refine" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "profile": {
      "current_role": "Senior Software Engineer",
      "target_role": "Engineering Manager",
      "years_experience": 8,
      "skills": ["Python"],
      "industry": "Information Technology"
    },
    "refinementRequest": {
      "freeTextRequest": "Prioritize stakeholder communication this month",
      "timelineMonths": 18,
      "stageOrder": ["Foundation", "Growth"],
      "skillPriorities": [{ "skill": "Communication", "priority": "priority" }]
    },
    "currentTrajectory": {
      "stages": [
        { "number": 1, "name": "Growth", "timelineLabel": "6m", "milestones": [], "skills": [] },
        { "number": 2, "name": "Foundation", "timelineLabel": "6m", "milestones": [], "skills": [] }
      ],
      "detailsCache": {}
    }
  }' | jq .
```

---

## `POST /internal/trajectory/curate-focus`

Return exactly **3** ranked monthly focus actions (dual-written as week + month) for the current trajectory state **without** regenerating milestones. LLM-first with deterministic fallback.

**Request body**

| Field | Type | Required | Notes |
|-------|------|----------|--------|
| `profile` | object | yes | Same **`ProfileSnapshot`** |
| `stages` | array | yes | Current roadmap stages; milestones may include `status` |
| `detailsCache` | object | no | Existing cache; optional seed `thisWeekActions` are deduped then re-ranked |
| `pace` | object | no | Progress context for ranking (see below) |

**`pace`**

| Field | Type | Default | Notes |
|-------|------|---------|--------|
| `currentStageNumber` | int \| null | null | Override; when omitted, inferred from open milestones |
| `trajectoryProgressPct` | float | `0` | Overall progress 0–100 |
| `sessionsCount` | int | `0` | Engagement boost for current-stage candidates |
| `estCompletionMonths` | int \| null | null | Urgency boost when ≤ 6 months |

**200 — response body**

```json
{
  "thisWeekActions": [
    { "action": "Finish stakeholder review", "stageName": "Foundation", "stageNumber": 1 },
    { "action": "Draft growth plan", "stageName": "Growth", "stageNumber": 2 },
    { "action": "Discuss next steps toward Staff Engineer with your manager", "stageName": "Foundation", "stageNumber": 1 }
  ],
  "thisMonthActions": [
    { "action": "Finish stakeholder review", "stageName": "Foundation", "stageNumber": 1 },
    { "action": "Draft growth plan", "stageName": "Growth", "stageNumber": 2 },
    { "action": "Discuss next steps toward Staff Engineer with your manager", "stageName": "Foundation", "stageNumber": 1 }
  ],
  "focusSource": "deterministic_fallback"
}
```

**`thisWeekActions[]` / `thisMonthActions[]`** — always length **3**, identical during transition; see **Focus action curation** above.

**422** — invalid body (e.g. malformed `pace` values).

```bash
curl -s -X POST "$BASE/internal/trajectory/curate-focus" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "profile": {
      "current_role": "Software Engineer",
      "target_role": "Staff Engineer",
      "years_experience": 5,
      "skills": ["Python"],
      "industry": "Technology"
    },
    "stages": [
      {
        "number": 1,
        "name": "Foundation",
        "milestones": [
          {
            "name": "Ship RFC",
            "status": "in_progress",
            "recommendedActions": ["Finish stakeholder review"]
          }
        ],
        "skills": []
      }
    ],
    "pace": {
      "currentStageNumber": 1,
      "trajectoryProgressPct": 12.5,
      "sessionsCount": 2
    }
  }' | jq .
```

---

## `POST /internal/trajectory/scoped-recalc`

Recalculate **one stage/section** after a user event (Type 2). Returns only the updated stage plus a `detailsCachePatch` — sibling stages are **not** returned and must not be overwritten by the caller.

**Request body**

| Field | Type | Required | Notes |
|-------|------|----------|--------|
| `profile` | object | yes | Same **`ProfileSnapshot`** |
| `scope` | object | yes | Exactly one of `stageNumber` or `stageName` (case-insensitive name match) |
| `trigger` | string | no | `milestone_done` \| `skill_acquired` \| `session_completed` \| `manual` (default) |
| `currentTrajectory` | object | yes | Prior generate-milestones/refine payload (`stages`, `detailsCache`) |
| `eventContext` | object | no | Event metadata for the trigger |

**`scope`**

| Field | Type | Notes |
|-------|------|--------|
| `stageNumber` | int | 1-based stage number |
| `stageName` | string | Exact stage title match (case-insensitive) |

**`eventContext`**

| Field | Type | Notes |
|-------|------|--------|
| `milestoneName` | string | Completed or targeted milestone (for `milestone_done`) |
| `skillName` | string | Acquired skill (for `skill_acquired`) |
| `sessionId` | string | Session reference (for `session_completed`) |

**200 — response body**

```json
{
  "stage": {
    "number": 1,
    "name": "Foundation",
    "timelineLabel": "6m",
    "milestones": [
      {
        "sortOrder": 1,
        "name": "Build on: Completed item",
        "description": "Follow-up actions after completing Completed item.",
        "rationale": "Maintain momentum after milestone completion.",
        "recommendedActions": [
          "Document learnings from Completed item",
          "Share outcomes with your manager"
        ],
        "careerValueInr": 400000
      }
    ],
    "skills": [{ "name": "Python" }, { "name": "Execution & Delivery" }]
  },
  "detailsCachePatch": {
    "thisWeekActions": [
      { "action": "Document learnings from Completed item", "stageName": "Foundation", "stageNumber": 1 },
      { "action": "Share outcomes with your manager", "stageName": "Foundation", "stageNumber": 1 },
      { "action": "Review progress on Foundation", "stageName": "Foundation", "stageNumber": 1 }
    ]
  }
}
```

**Behavior**

- Uses LLM when chat provider is configured; otherwise deterministic fallback (same helpers as refine).
- Re-curates exactly **3** `thisWeekActions` into `detailsCachePatch` when focus actions change.
- Backend merges `stage` into the matching row and applies `detailsCachePatch` to `details_cache` (not implemented in AI service).

**422 / 503** — structured error envelope (see **Structured errors** above).

```bash
curl -s -X POST "$BASE/internal/trajectory/scoped-recalc" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "profile": {
      "current_role": "Software Engineer",
      "target_role": "Staff Engineer",
      "years_experience": 5,
      "skills": ["Python"],
      "industry": "Technology"
    },
    "scope": { "stageNumber": 1 },
    "trigger": "milestone_done",
    "eventContext": { "milestoneName": "Ship RFC" },
    "currentTrajectory": {
      "stages": [
        {
          "number": 1,
          "name": "Foundation",
          "timelineLabel": "6m",
          "milestones": [
            {
              "sortOrder": 1,
              "name": "Ship RFC",
              "status": "done",
              "recommendedActions": ["Document learnings"]
            }
          ],
          "skills": [{ "name": "Python" }]
        }
      ],
      "detailsCache": {}
    }
  }' | jq .
```

---

## `POST /internal/trajectory/drift-regen`

Regenerate a **full milestones payload** using drift metadata since the last run (Type 3). Response includes stages/detailsCache plus AI-owned `changeSummary` / `significant`. Empty `currentTrajectory.stages` → **422 `TRAJECTORY_EMPTY`**. Overnight callers: catalog fallback is success; retry only `503`.

**Request body**

| Field | Type | Required | Notes |
|-------|------|----------|--------|
| `catalogTrajectoryId` | string | yes | Catalog trajectory primary key |
| `profile` | object | yes | Same **`ProfileSnapshot`** |
| `driftContext` | object | yes | Delta since last generation/regen |
| `currentTrajectory` | object | yes | Current roadmap snapshot (`stages` required non-empty, `detailsCache`) |

**`driftContext`**

| Field | Type | Default | Notes |
|-------|------|---------|--------|
| `sinceGeneratedAt` | string \| null | null | ISO timestamp of last generation |
| `sessionsSinceLastRun` | int | `0` | Sessions completed since last regen |
| `milestonesCompleted` | string[] | `[]` | Milestone names completed since last run |
| `skillsAcquired` | string[] | `[]` | Skills marked acquired since last run |
| `stageDeltas` | array | `[]` | Per-stage delta objects (see below) |
| `trajectoryProgressPct` | float | `0` | Overall progress 0–100 |
| `currentStageNumber` | int \| null | null | Optional override for focus stage inference |

**`stageDeltas[]`**

| Field | Type | Notes |
|-------|------|--------|
| `stageNumber` | int | Stage order |
| `stageName` | string | Stage title |
| `milestonesCompleted` | int | Count completed in this stage since last run |
| `milestonesAdded` | int | Count added in this stage since last run |

**200 — response body**

Same shape as **generate-milestones**:

```json
{
  "stages": [
    {
      "number": 1,
      "name": "Foundation",
      "timelineLabel": "6m",
      "milestones": [
        {
          "sortOrder": 1,
          "name": "Completed item",
          "description": "Already done",
          "rationale": "Prior progress retained",
          "recommendedActions": ["Document learnings"],
          "careerValueInr": 400000,
          "status": "done"
        },
        {
          "sortOrder": 2,
          "name": "Next focus milestone",
          "description": "Adjusted after drift regen",
          "rationale": "Accounts for recent session activity",
          "recommendedActions": ["Schedule deep work block"],
          "careerValueInr": 400000
        }
      ],
      "skills": [{ "name": "Python" }, { "name": "Leadership" }]
    }
  ],
  "detailsCache": {
    "skillGaps": [{ "name": "System Design", "criticality": "important" }],
    "yearByYear": [],
    "skillProgress": [],
    "thisWeekActions": [
      { "action": "Schedule deep work block", "stageName": "Foundation", "stageNumber": 1 },
      { "action": "Document learnings", "stageName": "Foundation", "stageNumber": 1 },
      { "action": "Review progress on Foundation", "stageName": "Foundation", "stageNumber": 1 }
    ],
    "thisMonthActions": [
      { "action": "Schedule deep work block", "stageName": "Foundation", "stageNumber": 1 },
      { "action": "Document learnings", "stageName": "Foundation", "stageNumber": 1 },
      { "action": "Review progress on Foundation", "stageName": "Foundation", "stageNumber": 1 }
    ],
    "focusSource": "llm"
  },
  "changeSummary": [
    {
      "line": "New skill gap added: aws",
      "rationale": "Derived from structural trajectory diff",
      "category": "skill_gap",
      "factIds": ["skill_gap:aws"]
    }
  ],
  "significant": true
}
```

**Fallback policy**

1. Schema-reflect LLM drift regen (normalize/enrich) when chat provider is configured.
2. On reflect exhaustion / malformed JSON / mock provider → catalog mapping for `catalogTrajectoryId` (**success**).
3. Merge `status` / `_prevStatus` from `currentTrajectory`; preserve `skillGaps`/`yearByYear` when LLM omits them.
4. Re-curate focus (LLM-first) + attach grounded `changeSummary`.
5. Done logs: `used_llm`, `fallback_reason`, `current_stage_inferred`, `stage_count`, `change_summary_count`, `reflect_attempts`.

**404 / 422 / 503** — structured error envelope (see **Structured errors** above).

```bash
curl -s -X POST "$BASE/internal/trajectory/drift-regen" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "catalogTrajectoryId": "traj_eng_senior_swe_to_staff_engineer",
    "profile": {
      "current_role": "Senior Software Engineer",
      "target_role": "Staff Engineer",
      "years_experience": 8,
      "skills": ["Python", "System Design"],
      "industry": "Technology"
    },
    "driftContext": {
      "sinceGeneratedAt": "2026-01-01T00:00:00Z",
      "sessionsSinceLastRun": 2,
      "milestonesCompleted": ["Ship RFC"],
      "skillsAcquired": ["Leadership"],
      "trajectoryProgressPct": 35.0,
      "stageDeltas": [
        {
          "stageNumber": 1,
          "stageName": "Foundation",
          "milestonesCompleted": 1,
          "milestonesAdded": 0
        }
      ]
    },
    "currentTrajectory": {
      "stages": [
        {
          "number": 1,
          "name": "Foundation",
          "timelineLabel": "6m",
          "milestones": [
            { "sortOrder": 1, "name": "Ship RFC", "status": "done" }
          ],
          "skills": [{ "name": "Python" }]
        }
      ],
      "detailsCache": {}
    }
  }' | jq .
```

---

## Deduped on-demand rows

If lexical retrieval returns nothing, the service may **generate** a trajectory and persist it. The same **normalized** question reuses the row via **`document.rag_query_fingerprint`** (see `normalize_rag_query_fingerprint` in code).

---

## Related environment variables

See **`apps/AI/.env.example`** for full list. Key flags for **product path retrieval** (BFF) vs **RAG**:

| Variable | Default | Scope | Purpose |
|----------|---------|-------|---------|
| `TAXONOMY_SOURCE` | `postgres` | BFF + RAG query expansion | `postgres` (migration `006_role_taxonomy.sql`) or `json` (`taxonomy/v1/taxonomy.json`) |
| `TAXONOMY_JSON_PATH` | *(auto)* | Taxonomy loader | Override path to taxonomy JSON when `TAXONOMY_SOURCE=json` |
| `RETRIEVAL_RRF_K` | `60` | BFF only | RRF constant when merging lexical + dense (+ optional SPLADE) ranked lists |
| `LEXICAL_RRF_WEIGHT` / `DENSE_RRF_WEIGHT` / `SPLADE_RRF_WEIGHT` | `1.0` each | BFF hybrid | Per-leg weight in RRF merge (`hybrid.rrf` log event) |
| `TRAJECTORY_BFF_MIN_RANK` | `40` | BFF only | Min retrieval score (0–100); LLM fallback when top hit is below |
| `TRAJECTORY_BFF_MIN_PROFILE_FIT` | `60` | BFF only | Min profile-fit score (0–100); LLM fallback when top hit is below |
| `ROLE_RESOLUTION_USE_SKILLS` | `true` | BFF role resolution | Skill overlap + YoE disambiguation when title aliases are missing or ambiguous |
| `ROLE_LEVEL_SKILLS_SOURCE` | `postgres` | BFF role resolution | `postgres` (migration `008_role_level_skills.sql`) or `json` (`taxonomy/v1/role_level_skills.json`) |
| `ROLE_RESOLUTION_SKILL_MIN_SCORE` | `35` | BFF role resolution | Minimum 0–100 skill overlap score to accept a skill-only level match |
| `TRAJECTORY_BFF_LLM_FALLBACK` | `true` | BFF only | Generate/reuse catalog row via LLM when gate fails; also enables milestone LLM fallback |
| `ASPIRATION_REALISM_TRIGGER_SCORE` | `40` | BFF realism | `requiresRealityCheck` when score is below this |
| `ASPIRATION_REALISM_MAX_LEVELS_PER_YEAR` | `1.0` | BFF realism | Level-pace budget for aspiration scoring |
| `ASPIRATION_REALISM_DOMAIN_SWITCH_MIN_YEARS` | `3` | BFF realism | Min years before a domain switch is scored as realistic |
| `TRAJECTORY_RAG_MIN_RANK` | `0` | RAG only | Same rank gate semantics for `/trajectories/rag` (lexical-only retrieval) |
| `SPLADE_ENABLED` | `false` | BFF (T5) | Third sparse leg; requires migration `007_*` and `torch` at runtime |
| `SPLADE_MODEL` / `SPLADE_TOP_K` | see `.env.example` | BFF (T5) | SPLADE encoder model and sparse vector truncation |

**Movement classification** (vertical / horizontal / lateral / unknown) is automatic from resolved profile roles — no env flag. Structured log events: `taxonomy.lookup`, `movement.classified`, `hybrid.rrf`, `bff.fallback_gate`, `bff.llm_fallback`, `bff.milestones.fallback`.

Other common vars: `TRAJECTORY_RAG_MIN_RANK`, `RAG_TOON_TOKEN_STATS`, embedding/chat providers, GCP / Vertex, Redis/Celery for background RAG jobs.

### Chat via OpenRouter with a Gemini fallback

Any OpenAI-compatible host can be the primary chat model, with Vertex Gemini behind it. Embeddings stay on Vertex (`LLM_EMBEDDING_PROVIDER=vertex`).

| Variable | Example | Purpose |
|----------|---------|---------|
| `LLM_CHAT_PROVIDER` | `openai_compatible` | Primary chat model is an OpenAI-compatible host |
| `OPENAI_COMPATIBLE_BASE_URL` | `https://openrouter.ai/api` | No trailing `/v1` — the client appends `/v1/chat/completions` |
| `OPENAI_COMPATIBLE_MODEL` | `deepseek/deepseek-v4.1-flash` | Model slug on the host |
| `OPENAI_COMPATIBLE_API_KEY` | *(secret)* | Host API key |
| `LLM_CHAT_FALLBACK_PROVIDER` | `vertex` | On rate limit / unavailability after retries, the same call goes to `GEMINI_CHAT_MODEL`, then `GEMINI_FALLBACK_CHAT_MODEL`. Empty = no fallback |

**Privacy:** every request to an `openrouter.ai` URL is sent with `provider: {"zdr": true, "data_collection": "deny"}` — routing is restricted to Zero Data Retention endpoints that do not collect prompts. This is enforced in code, not configurable. If no such endpoint can serve the model, OpenRouter rejects the call and the Gemini fallback answers. Also restrict the account itself in OpenRouter → Settings → Privacy.

**Fallback triggers** (after the shared `LLM_RETRY_*` backoff on 408/429/5xx/timeouts): rate limit (429), no eligible provider (404/503), out of credits (402), bad key or guardrail block (401/403), model down (502), timeout, and errors OpenRouter reports inside a `200` body. A malformed request (400/422) is **not** retried on Gemini. Each fallback logs `llm.fallback primary=… fallback=… reason=…`.
