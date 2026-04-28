# Lyftrr AI service (FastAPI)

Career trajectory search, RAG answers, and optional **background RAG jobs** with polling and retries.

**Base URL** (local): `http://127.0.0.1:8000` — prefix **`/trajectories`** for the endpoints below.

Configure **`apps/AI/.env`** (see `.env.example`): `DATABASE_URL`, `LLM_CHAT_PROVIDER`, Vertex/vLLM/Ollama vars, embeddings for retrieval-related features.

---

## Trajectory RAG

### Synchronous answer (`POST /trajectories/rag`)

Runs retrieval → optional on-demand catalog generation → LLM answer in **one HTTP request**. Use when the client can wait for the full pipeline.

**Request body** (`TrajectoryRAGRequest`):

| Field | Type | Default | Notes |
|--------|------|---------|--------|
| `q` | string | required | User question |
| `limit` | int | 8 | Max paths used as context (1–20) |
| `context_format` | `"toon"` \| `"plain"` | `toon` | Prompt serialization |
| `brief_answer` | bool | false | Shorter LLM answer (fewer output tokens) |
| `include_token_stats` | bool | false | Include JSON vs TOON token comparison in response |
| `min_rank` | float \| null | env | Below this retrieval rank, discard hits and generate (see `.env.example`) |
| `full_documents_in_context` | bool | false | If true, full catalog JSON in prompt (large / expensive) |
| `industry`, `transition_type`, `career_stage`, `tags` | optional | | Same filters as `/search` |

**Response** (`TrajectoryRAGResponse`): `query`, `answer`, `model`, `retrieval_count`, `trajectories[]` (`trajectory_id`, `is_generated`, `score`), `context_format`, optional `token_stats`.

```bash
curl -s -X POST http://127.0.0.1:8000/trajectories/rag \
  -H "Content-Type: application/json" \
  -d '{"q":"How can I grow from technical lead to engineering manager","limit":1}' | jq .
```

---

## Background RAG jobs

Use when you want a **`job_id`** immediately and to **poll** status, progress, and result—or **retry** after a failure.

**Limits:** Job state is stored **in memory** in the API process. Restarts lose jobs; multiple replicas do **not** share state—use a shared queue/Redis in production if needed.

### 1. Enqueue — `POST /trajectories/rag/jobs`

Same JSON body as **`POST /trajectories/rag`**.

**Response:**

```json
{
  "job_id": "ragjob_…",
  "status": "queued"
}
```

```bash
JOB=$(curl -s -X POST http://127.0.0.1:8000/trajectories/rag/jobs \
  -H "Content-Type: application/json" \
  -d '{"q":"Your question","limit":1}' | jq -r .job_id)
echo "$JOB"
```

### 2. Poll status — `GET /trajectories/rag/jobs/{job_id}`

**Response** (`RAGJobStatusResponse`):

| Field | Meaning |
|--------|---------|
| `status` | `queued` → `processing` → `completed` or `failed` |
| `progress_percent` | Approximate 0–100 |
| `message` | Current step (e.g. searching catalog, calling LLM) |
| `retry_count` | Number of times the job was re-queued after failure |
| `result` | Full `TrajectoryRAGResponse` when `status` is `completed` |
| `error` | Error message when `status` is `failed` |
| `created_at`, `updated_at` | ISO timestamps |

```bash
curl -s "http://127.0.0.1:8000/trajectories/rag/jobs/$JOB" | jq .
```

Poll until `status` is `completed` or `failed`, then read `result` or `error`.

### 3. Retry a failed job — `POST /trajectories/rag/jobs/{job_id}/retry`

Only when **`status` is `failed`**. Re-runs the **same stored request** under the **same `job_id`** (counter **`retry_count`** increments).

**Responses:**

- **200** — `{ "job_id", "status": "queued", "retry_count" }`
- **404** — unknown `job_id`
- **409** — job is `queued` / `processing` / `completed` (not retryable in those states)
- **400** — no stored request (legacy job)

```bash
curl -s -X POST "http://127.0.0.1:8000/trajectories/rag/jobs/$JOB/retry" | jq .
```

### Example: enqueue → poll loop → retry on failure

```bash
BASE=http://127.0.0.1:8000
JOB=$(curl -s -X POST "$BASE/trajectories/rag/jobs" \
  -H "Content-Type: application/json" \
  -d '{"q":"Example question","limit":1}' | jq -r .job_id)

while true; do
  ST=$(curl -s "$BASE/trajectories/rag/jobs/$JOB" | jq -r .status)
  curl -s "$BASE/trajectories/rag/jobs/$JOB" | jq '{status, progress_percent, message, retry_count, error}'
  [ "$ST" = "completed" ] && break
  [ "$ST" = "failed" ] && curl -s -X POST "$BASE/trajectories/rag/jobs/$JOB/retry" | jq . && continue
  sleep 0.5
done

curl -s "$BASE/trajectories/rag/jobs/$JOB" | jq .result
```

---

## Other trajectory endpoints (quick reference)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/trajectories/search` | Lexical / fuzzy search |
| POST | `/trajectories/batch` | Full rows by `trajectory_ids` |
| GET | `/trajectories/{trajectory_id}` | Single catalog document |

Health: **`GET /health`** (see `app/routers/health.py`).

---

## Deduped on-demand catalog rows

When retrieval is empty, the service may **generate** a trajectory JSON and persist it. Repeated **same normalized question** reuses the row via `document.rag_query_fingerprint` (see `normalize_rag_query_fingerprint`).

---

## Related env vars

See **`apps/AI/.env.example`** for `TRAJECTORY_RAG_MIN_RANK`, `RAG_TOON_TOKEN_STATS`, embedding/chat providers, and GCP settings.
