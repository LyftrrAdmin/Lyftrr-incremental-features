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

### Internal-only (Node BFF / worker)

Requires header **`X-Internal-Api-Key`** matching **`LYFTRR_INTERNAL_API_KEY`** on the AI service. Not for browser clients.

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/internal/trajectory/generate-paths` | Path cards from lexical (+ optional dense) catalog retrieval |
| `POST` | `/internal/trajectory/generate-milestones` | Map catalog `document` → `stages` + `detailsCache` for a selected path |
| `POST` | `/internal/trajectory/refine` | In-place milestone/detail refinement (same response shape as generate-milestones) |

**Auth:** every internal route requires header **`X-Internal-Api-Key`** equal to **`LYFTRR_INTERNAL_API_KEY`** in `apps/AI/.env` (must match **`AI_INTERNAL_API_KEY`** in `apps/backend/.env` when the Node worker calls here). **Not for browsers.**

| HTTP | Meaning |
|------|---------|
| `401` | Missing or wrong `X-Internal-Api-Key` |
| `503` | `LYFTRR_INTERNAL_API_KEY` unset on the AI service |
| `404` | `POST .../generate-milestones` — unknown `catalogTrajectoryId` |

Request bodies use **snake_case** for `profile` (as the worker sends). **`catalogTrajectoryId`** accepts camelCase (Pydantic alias on generate-milestones).

Replace `BASE` and `KEY` for your environment (local default **`BASE=http://127.0.0.1:8000`**).

```bash
export BASE=http://127.0.0.1:8000
export KEY='your-lyftrr-internal-api-key'
```

### `POST /internal/trajectory/generate-paths`

Returns `{ "paths": [ ... ] }` — BFF path cards (names, match %, salary LPA string, etc.). Catalog + retrieval must be configured; otherwise behavior depends on data/LLM settings.

```bash
curl -s -X POST "$BASE/internal/trajectory/generate-paths" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "profile": {
      "current_role": "Senior Software Engineer",
      "target_role": "Engineering Manager",
      "years_experience": 8,
      "skills": ["Python", "system design"],
      "industry": "Information Technology",
      "career_ambition": "People leadership",
      "target_timeline": "24 months"
    }
  }' | jq .
```

### `POST /internal/trajectory/generate-milestones`

Body: **`catalogTrajectoryId`** (UUID string stored as `career_trajectories.trajectory_id`) + **`profile`**. Response: **`stages`** (UI roadmap tree) and **`detailsCache`** (insights / this-week actions, etc.). Use an id from **`GET /trajectories/search`** or **`GET /trajectories/{trajectory_id}`**.

```bash
curl -s -X POST "$BASE/internal/trajectory/generate-milestones" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Api-Key: $KEY" \
  -d '{
    "catalogTrajectoryId": "REPLACE_WITH_REAL_TRAJECTORY_ID",
    "profile": {
      "current_role": "Senior Software Engineer",
      "target_role": "Engineering Manager",
      "years_experience": 8,
      "skills": ["Python"],
      "industry": "Information Technology"
    }
  }' | jq .
```

### `POST /internal/trajectory/refine`

In-place adjustment only (no new path cards). Body: **`profile`** (same shape), **`refinementRequest`** (optional fields: `freeTextRequest`, `timelineMonths`, `stageOrder`, `skillPriorities`), **`currentTrajectory`** — object with at least **`stages`** (and usually **`detailsCache`**), matching the generate-milestones output shape. Response matches generate-milestones: **`stages`** + **`detailsCache`**.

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
      "catalogTrajectoryId": "optional-echo-id",
      "stages": [
        {
          "number": 1,
          "name": "Growth",
          "timelineLabel": "6m",
          "milestones": [],
          "skills": []
        },
        {
          "number": 2,
          "name": "Foundation",
          "timelineLabel": "6m",
          "milestones": [],
          "skills": []
        }
      ],
      "detailsCache": {}
    }
  }' | jq .
```

Optional: pass **`X-Correlation-Id`** (same as the Node worker) for log correlation.

Field-level schemas for **public** `/trajectories/*` live in **`app/schemas.py`**. Public examples below are **illustrative** (your DB and LLM output will vary).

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

**Query parameters** (all optional except using at least `q` for meaningful results): `q`, `industry`, `transition_type`, `career_stage`, `tags` (repeatable / array per client), `limit` (1–50, default 20).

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

`document` is the full catalog JSON object (large). **`rank`** is the fused retrieval score used for ordering.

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

```bash
curl -s -X POST http://127.0.0.1:8000/trajectories/batch \
  -H "Content-Type: application/json" \
  -d '{"trajectory_ids":["traj_eng_senior_swe_to_engineering_manager"]}' | jq .
```

---

## `POST /trajectories/rag`

Synchronous RAG: retrieve → optional generated trajectory row → LLM answer in **one** request.

Retrieval uses the same lexical pipeline as `/search`; see [`docs/trajectory-lexical-retrieval.md`](docs/trajectory-lexical-retrieval.md).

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
| `TRAJECTORY_BFF_MIN_RANK` | `0` | BFF only | Drop weak top hit before path cards; `0` = fallback only on empty retrieval |
| `TRAJECTORY_BFF_LLM_FALLBACK` | `true` | BFF only | Generate/reuse catalog row via LLM when retrieval empty or below min rank |
| `TRAJECTORY_RAG_MIN_RANK` | `0` | RAG only | Same rank gate semantics for `/trajectories/rag` (lexical-only retrieval) |
| `SPLADE_ENABLED` | `false` | BFF (T5) | Third sparse leg; requires migration `007_*` and `torch` at runtime |
| `SPLADE_MODEL` / `SPLADE_TOP_K` | see `.env.example` | BFF (T5) | SPLADE encoder model and sparse vector truncation |

**Movement classification** (vertical / horizontal / lateral / unknown) is automatic from resolved profile roles — no env flag. Structured log events: `taxonomy.lookup`, `movement.classified`, `hybrid.rrf`, `bff.llm_fallback`, `bff.rank_rejected`.

Other common vars: `TRAJECTORY_RAG_MIN_RANK`, `RAG_TOON_TOKEN_STATS`, embedding/chat providers, GCP / Vertex, Redis/Celery for background RAG jobs.
