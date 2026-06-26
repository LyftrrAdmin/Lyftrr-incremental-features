# Architecture improvements & future direction

Living document for intentional trade-offs in the Lyftrr stack, why they exist today, and how to evolve the system without a big-bang rewrite.

**Last updated:** 2026-05-25 (taxonomy + level progression)

---

## Current state (as built)

Lyftrr’s AI-related runtime splits across three logical roles:


| Role                        | Where it runs                                           | Responsibility                                                                                       |
| --------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **HTTP API + job producer** | Node (`apps/backend`) — single process                  | Auth, REST/SSE, enqueue trajectory jobs, persist user data, resume parsing (Vertex Gemini)           |
| **Job consumer**            | Node (`apps/backend`) — **same process** as API         | BullMQ worker on `trajectory_jobs` queue: call FastAPI, write DB, publish SSE                        |
| **AI / retrieval service**  | Python FastAPI (`apps/AI`) — separate process/container | Catalog search (FTS + ILIKE + pgvector), path cards, milestone mapping, RAG, optional LLM generation |
| **Async RAG worker**        | Celery (`ai-celery`) — separate Python process          | Background RAG jobs only (not user trajectory flow)                                                  |


The frontend talks **only to Node**. Node talks to FastAPI over internal HTTP (`AI_SERVICE_URL` + `X-Internal-Api-Key`).

```mermaid
flowchart TB
  FE[Frontend] --> Node[Node backend]
  Node -->|enqueue| RedisQ[(Redis: trajectory_jobs)]
  Node -->|consume| RedisQ
  Node -->|HTTP internal| AI[FastAPI AI]
  Node -->|SSE pub/sub| RedisPub[(Redis: trajectory events)]
  RedisPub --> FE
  AI --> PG[(Postgres + pgvector)]
  Node --> PG
```



Key files:

- Enqueue: `apps/backend/src/services/trajectory.service.ts` → `apps/backend/src/workers/trajectory.queue.ts`
- Worker boot: `apps/backend/src/index.ts` → `startTrajectoryWorker()`
- Job execution: `apps/backend/src/services/trajectory-job-processor.ts`
- AI internal routes: `apps/AI/app/routers/internal_trajectory.py`

---

## Decision: BullMQ producer and consumer in the same Node process

### What we chose

The Express API **enqueues** trajectory jobs to Redis and a **BullMQ `Worker` in the same Node process** consumes them. There is no separate `worker` entrypoint or container today.

Example flow:

1. `POST /api/trajectory/generate` → `postGenerate()` → `enqueueTrajectoryJob()` → returns `jobId` immediately
2. Worker picks up job → `processTrajectoryJob()` → `fetch(AI_SERVICE_URL/internal/trajectory/...)` → persist → SSE progress

### Why (benefits today)

Even when producer and consumer share a process, the queue still buys us:

1. **Non-blocking HTTP** — generation can take 30–60s; the client gets a job ID and watches SSE instead of holding an HTTP connection.
2. **Durability** — job payload lives in Redis, not only in an in-memory fire-and-forget promise. Survives brief process hiccups better than `void doWork()`.
3. **Concurrency control** — worker `concurrency: 2` caps parallel FastAPI calls per instance.
4. **Code separation** — routes stay thin; `trajectory-job-processor.ts` owns the heavy orchestration.
5. **Observability** — Bull Board at `/admin/queues`.
6. **Scale path** — same queue contract works when workers move to dedicated replicas later; API code does not need to change.

### Accepted trade-offs

- **Extra moving part** — Redis must be up for trajectory generation (worker fails soft if Redis is down at boot).
- **Looks redundant in dev** — one laptop, one backend container: “why queue to yourself?” The payoff is async UX and a stable contract for later scaling, not load balancing at `N=1`.
- **Co-located failure domain** — if the Node process dies, both API and worker go down together until restart (jobs remain in Redis).

### What we explicitly did *not* do

- Process jobs synchronously inside the route handler (would block/time out).
- Call FastAPI directly from the route without a queue (loses durability and a clean scale boundary).

---

## Decision: FastAPI as a separate AI service (not “agent” logic in Node)

### What we chose

“AI brain” for trajectory **catalog retrieval and mapping** lives in Python (`apps/AI`). Node is an **orchestrator**: enqueue → HTTP → persist → SSE.

The product trajectory path is **retrieval-first**, not a multi-step LLM agent:

- **Path cards:** hybrid lexical + pgvector search over `career_trajectories`
- **Milestones / refine:** deterministic mapping over catalog JSON (no LLM in the happy path)
- **RAG:** retrieve → optional LLM catalog generation → single LLM answer (pipeline, not tool-loop agent)

Resume parsing is the exception: **Vertex Gemini runs in Node** (`resume-parser.service.ts`), not via FastAPI.

### Why

- Python ecosystem fits retrieval, pgvector, and LLM provider abstraction.
- Node stays the BFF for auth, user state, payments, and Drizzle schema.
- Internal API key boundary keeps AI service callable only from backend.

### Accepted trade-offs

- **Network hop** on every trajectory job (Node → FastAPI → Postgres).
- **Two deployables** to configure (`AI_SERVICE_URL`, matching internal keys).
- **Stub fallback** when AI is unreachable — good for dev, but production must have AI wired.

---

## Future implications

### When co-located BullMQ becomes a bottleneck


| Signal                                              | Likely cause                                                                                                    |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| API latency spikes during generation bursts         | Event-loop contention: worker + HTTP share one Node process                                                     |
| CPU pegged on backend during AI-heavy periods       | Same process doing JSON transforms + HTTP to FastAPI                                                            |
| Multiple backend replicas, duplicate work           | Without careful job locking, risk of double-processing if misconfigured (BullMQ normally prevents this per job) |
| Need to scale AI calls independently of API traffic | Worker concurrency fixed per instance; API replicas ≠ worker capacity                                           |


### When the FastAPI split pays off vs hurts

**Pays off:** catalog search, embeddings, RAG, Celery — different release cadence, Python ML stack, optional GPU/vLLM colocation.

**Hurts:** operational complexity (two services, two health checks, shared Postgres, credential sync).

### Celery vs BullMQ (don’t merge blindly)

- **BullMQ** — user-facing trajectory jobs (owned by Node domain).
- **Celery** — async RAG only (owned by Python domain).

Keep separate unless there is a strong reason to unify job infrastructure.

---

## Technical debt: hardcoded role titles in lexical search

### Decision (aligned)

- **Keep hybrid retrieval** — lexical/sparse leg + dense embeddings (pgvector). No move to dense-only.
- **Near term:** replace hardcoded query expansion with a **taxonomy-backed expansion** layer (data-driven, no deploy for new aliases).
- **Later (optional):** fine-tuned **SPLADE** (or BGE-M3 sparse leg) can replace or augment taxonomy expansion once eval proves value — not required for the first fix.
- **Taxonomy lives in isolation** — separate from trajectory catalog rows and from application code. Catalog references taxonomy IDs; query expansion reads taxonomy only.

### Current state (problem)

Lexical retrieval expands user queries via **hardcoded regex rules and title strings** in `apps/AI/app/services/query_normalize.py` (`augment_query_for_retrieval`). Examples today:

- IC level shorthands: `SDE-1` → `Software Engineer I`, `Junior`, `L3`, …
- Level bands: `SDE-2` → `Senior Software Engineer`, `SDE II`, …
- Role-family swaps: `developer` ↔ `software engineer`, `programmer`
- Modern titles: `platform engineer`, `founding engineer`, … → a fixed SWE/SDE token blob
- Manager shorthand: `EM` → `Engineering Manager`

These tokens feed Postgres FTS (`websearch_to_tsquery`) and ILIKE patterns in `trajectory_retrieval.fetch_trajectory_search`. The same module also hardcodes RAG level hints (`rag_level_hints`).

**Principle:** **No hardcoding of titles, synonyms, or level mappings in application code.** Aliases and ordinals live in an **isolated taxonomy** (structured data) plus catalog references — not in growing `if re.search(...)` blocks.

### Why it exists today

- Fast bootstrap for India tech-career abbreviations (SDE-1, L3, EM) before a taxonomy existed.
- Lexical search alone does not resolve synonyms; rules were added as a patch.
- Catalog rows already carry `start_aliases`, `target_aliases`, and `document.*.alternate_titles`, but query-side rules duplicate and drift from that data.
- **No career-level model** — retrieval does not know SDE-1 < SDE-4; it only matches strings and embedding similarity.

### Limitations


| Gap                       | Example                                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| Incomplete coverage       | `PM` vs `Product Manager`, `SRE` vs `DevOps`, cross-industry titles                          |
| Deploy to extend          | Every new alias needs a code change in `query_normalize.py`                                  |
| Drift                     | Query rules vs catalog `alternate_titles` can disagree                                       |
| Not bidirectional         | Indexing uses catalog text only; query rules are one-off expansions                          |
| **No level intelligence** | User at SDE-1 targeting SDE-4 may match a path that starts at Senior SDE — no ordinal filter |
| Maintenance burden        | Regex overlap (SDE-1, SDE I, sd1, …) grows without a single source of truth                  |


Dense retrieval (pgvector) partially backfills semantic gaps but does not enforce valid **progression** (upgrade vs lateral vs downgrade).

---

## Proposed: isolated career taxonomy (data model)

Taxonomy is **not** embedded in `career_trajectories.document` and **not** in Python/TypeScript. It is a first-class, versioned dataset the AI service loads at runtime (and optionally caches in Redis).

### Design goals

1. **Single source of truth** for canonical titles, aliases, and **ordinal level** within a track.
2. **Query expansion** — lookup aliases for FTS/ILIKE (no regex lists in code).
3. **Level-aware retrieval** — filter catalog rows when both profile roles resolve to known `level_id`s (ordinal compare).
4. **Catalog linkage** — trajectory rows reference taxonomy `level_id`s.
5. **Keep it small** — no cross-track equivalence tables or multi-stage resolution pipelines in v1.

**Out of scope for v1:** `level_equivalence` (cross-track lateral mapping), formal `role_resolution` config (confidence tiers, disambiguation specs). Role text → `level_id` is a **simple alias lookup** (normalize + exact match; fuzzy optional later). Unresolved roles skip level filter and rely on hybrid search as today.

### Option A — Postgres tables (recommended for prod)

```sql
-- Track = career ladder family (e.g. product_ic_eng, it_services_ic, analytics_ic)
CREATE TABLE role_tracks (
  track_id        TEXT PRIMARY KEY,
  display_name    TEXT NOT NULL,
  industry        TEXT,
  function        TEXT
);

-- Ordered levels within a track (ordinal is the level intelligence)
CREATE TABLE role_levels (
  level_id        TEXT PRIMARY KEY,          -- e.g. 'product_ic_eng.sde_1'
  track_id        TEXT NOT NULL REFERENCES role_tracks(track_id),
  ordinal         INTEGER NOT NULL,          -- 1 = most junior in track
  canonical_title TEXT NOT NULL,             -- 'Software Engineer I'
  UNIQUE (track_id, ordinal)
);

-- Many aliases per level; query expansion reads this table
CREATE TABLE role_aliases (
  alias_id        SERIAL PRIMARY KEY,
  level_id        TEXT NOT NULL REFERENCES role_levels(level_id),
  alias           TEXT NOT NULL,             -- 'SDE-1', 'L3', 'sde1'
  alias_normalized TEXT NOT NULL,            -- lower, collapsed whitespace
  UNIQUE (level_id, alias_normalized)
);
```

**Catalog linkage** (extend `career_trajectories`):

```sql
ALTER TABLE career_trajectories
  ADD COLUMN start_level_id TEXT REFERENCES role_levels(level_id),
  ADD COLUMN target_level_id TEXT REFERENCES role_levels(level_id);
```

Populate from existing `start_title` / `target_title` / `typical_level_band` during migration.

### Option B — Versioned YAML/JSON in repo (good for bootstrap)

```
apps/AI/taxonomy/
  v1/
    taxonomy.json       # tracks + levels + aliases (+ optional transition_rules)
```

See `apps/AI/taxonomy/v1/sample-taxonomy.json` for a minimal example. Loaded at AI service boot; export to SQL when stable.

### Runtime usage (replacing `query_normalize.py`)


| Step            | Today                     | With taxonomy (v1)                                                                                           |
| --------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Match role text | Hardcoded regex           | Normalize string → **exact** `role_aliases` lookup → `level_id` or null                                      |
| Expand query    | Hardcoded tokens          | Aliases for resolved `level_id`s + canonical titles                                                          |
| Filter catalog  | None                      | If both levels resolved: `catalog.start.ordinal <= user` AND `catalog.target.ordinal >= target` (same track) |
| Unresolved role | N/A                       | Skip level filter; hybrid search unchanged (graceful fallback)                                               |
| RAG level hints | `rag_level_hints()` regex | Compare ordinals when both sides resolved; else omit hint                                                    |


Application code: **normalize + alias lookup + ordinal compare** — no title strings, no resolution pipeline config in JSON.

### Movement classification (vertical vs horizontal)

After taxonomy resolves `current_level_id` and `target_level_id`, classify the user’s intent **before** hybrid ranking. Vertical and horizontal moves need **different catalog filters and top-4 selection rules**.

```mermaid
flowchart TD
  P[Profile current + target roles] --> L[Taxonomy alias lookup]
  L --> C{classify movement}
  C -->|same track, target.ordinal > current| V[vertical]
  C -->|different track_id| H[horizontal]
  C -->|same track, same ordinal| Lat[lateral within track]
  C -->|lookup miss| F[fallback: hybrid only]
  V --> VF[Vertical filter + rank rules]
  H --> HF[Horizontal filter + rank rules]
  VF --> R[Top 4 path cards]
  HF --> R
  Lat --> HF
  F --> R
```



**Derive from taxonomy (v1 — no extra JSON config):**


| Movement     | Condition                                                                    | Meaning                                      |
| ------------ | ---------------------------------------------------------------------------- | -------------------------------------------- |
| `vertical`   | `current.track_id == target.track_id` and `target.ordinal > current.ordinal` | IC ladder climb (SDE-1 → SDE-3)              |
| `horizontal` | `current.track_id != target.track_id`                                        | Track change (SDE → PM, SDE → Program Owner) |
| `lateral`    | Same track, same ordinal                                                     | Title/company change, not level climb        |
| `unknown`    | Either level unresolved                                                      | Skip movement rules; hybrid search as today  |


Catalog already tags rows with `transition_type` (e.g. `vertical_growth`, `ic_to_management`, `horizontal_pivot`) — use together with taxonomy movement, not instead of it.

#### Vertical selection (e.g. SDE-1 → SDE-3 or SDE-4)

**Insight:** Early-stage **principles overlap** across targets on the same ladder. A path documented to SDE-4 often subsumes a path to SDE-3 (shared foundation stages).


| Rule                    | Behavior                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| **Filter**              | Same `track_id`; `catalog.start.ordinal <= current`; `catalog.target.ordinal >= target`         |
| **Superset allowed**    | User targets SDE-3 (ord 3) → may surface catalog paths with `target.ordinal` 3 **or 4** (not 2) |
| **Prefer exact target** | Rank boost when `catalog.target.ordinal == target.ordinal`                                      |
| **Diversify top 4**     | Vary timeline, effort, industry — not four copies of the same ladder story                      |
| **Do not mix tracks**   | Never show PM path for SDE-1 → SDE-3                                                            |


SDE-1 → SDE-3 and SDE-1 → SDE-4 can draw from **overlapping** catalog rows; hybrid search picks the best fit among vertically valid paths.

#### Horizontal selection (e.g. SDE → PM vs SDE → Program Owner)

**Insight:** Cross-track moves are **not interchangeable**. PM and Program Owner are different `track_id`s with different skills, stages, and catalog rows.


| Rule                                 | Behavior                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| **Filter**                           | **Strict** `catalog.target_level_id` (or target track) must match resolved target — no superset across horizontal targets |
| **No ordinal compare across tracks** | PM ord 1 ≠ Program Owner ord 1 for filtering purposes                                                                     |
| **transition_type**                  | Prefer `horizontal_pivot` / function-specific catalog rows                                                                |
| **Hybrid rank**                      | Skills, industry, ambition within the **single** target track only                                                        |
| **Top 4**                            | Four distinct paths to the **same** target role family — not blended across PM vs Program Owner                           |


#### Special case: IC → EM (`ic_to_management`)

Treat as **horizontal** (different track) for filtering, even though it feels like “promotion.” Do not reuse IC vertical superset logic.

#### Where this lives in code

Today `retrieve_merged_paths()` passes `transition_type=None` and ignores movement — **wire movement classification in T3** alongside level FK backfill:

1. `classify_movement(current_level, target_level) → vertical | horizontal | lateral | unknown`
2. `filter_catalog_by_movement(candidates, movement, profile)`
3. `retrieve_merged_paths()` hybrid rank on filtered set → top 4

Hybrid search **stays**; movement rules replace one-size-fits-all ordinal filter.

### Skills as soft signal: roles, matching, and roadmap

Skills are **not** a hard classifier (“4/5 = this role”). They are a **soft, structured signal** layered on top of title-based taxonomy lookup — used to disambiguate messy input, strengthen trajectory match, assess readiness, and **personalize** the roadmap the user actually walks.

> **Implementation status (2026-06-16):** S0–S4 below are largely **not yet built** — `role_level_skills` is schema-only, role resolution ignores skills, and there is no structured skill-overlap matching leg. See [Skill ↔ trajectory gaps](./skill-trajectory-gaps.md) for the grounded gap analysis with code references.

**Prerequisite:** `role_level_skills` (see [data model](./data-model-skills-roles-trajectories.md)) — each `level_id` declares expected skills with `importance` (`core` / `nice_to_have`) and `proficiency`. Profile skills are already catalog keys (`python`, `system_design`, …).

#### 1. Role resolution (soft, alongside title)

When the user types a current or target role, resolution should combine **title alias lookup** and **skill overlap** — neither alone is authoritative.


| Signal                               | Weight                    | Notes                                                                      |
| ------------------------------------ | ------------------------- | -------------------------------------------------------------------------- |
| Exact / fuzzy alias → `level_id`     | High when match is strong | Primary path when title is clean                                           |
| Skill overlap vs `role_level_skills` | Soft boost / tie-break    | Helps when title is vague (“Senior Engineer”, “Tech Lead”)                 |
| Years of experience                  | Guardrail                 | Cap obviously wrong levels (SDE-1 with 12 YoE → disambiguate, don’t force) |
| Target role (for current)            | Context                   | User saying SDE-3 → current likely not Staff                               |


**Output:** `resolved_level_id` + `confidence` (not binary). Low confidence → wider trajectory filter + hybrid search; do not silently pick one level.

Example scoring (illustrative, tune in eval):

```
role_score(level) =
  w_title * title_match(level)
  + w_core  * (core_skills_matched / core_skills_total)
  + w_nice  * (nice_to_have_matched / nice_to_have_total) * 0.3
```

Use the top candidate(s) within a track for movement classification; if title and skills disagree across tracks, prefer title for **horizontal** intent but surface skill-based alternative in copy (“Your skills also align with …”).

#### 2. Trajectory matching (additional leg, not replacement)

Today matching is title + hybrid text/embedding. Skills add a **structured rerank leg** after movement filter:

```mermaid
flowchart TD
  P[Profile: title + skill keys] --> R[Resolve levels title + skills soft]
  R --> M[Movement filter on catalog]
  M --> H[Hybrid lexical + dense]
  P --> SK[Skill overlap vs start/target role_level_skills]
  H --> MERGE[Merge scores]
  SK --> MERGE
  MERGE --> Top4[Top 4 path cards]
```




| Leg                       | What it measures                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Hybrid (existing)         | Narrative fit: stages, industry, ambition text                                                               |
| Skill overlap (new)       | Fit to **start** level (am I ready to begin this path?) and **target** level (does this path close my gaps?) |
| Movement rules (existing) | Valid vertical superset / strict horizontal track                                                            |


Skill overlap should **not** override horizontal strictness (SDE skills must not surface PM paths unless target track is PM).

#### 3. Readiness: two assessments before transition

Before treating a trajectory as “yours,” assess gaps in **two buckets**:


| Bucket                     | Question                                                        | Source                                                                                                      | Roadmap use                                                                                    |
| -------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Current-role readiness** | Do I already meet the bar for my *starting* level on this path? | `role_level_skills` for `start_level_id` minus `profile.skills`                                             | Pre-transition stage: shore up missing **core** skills so the first catalog stage is realistic |
| **Transition readiness**   | What do I need for the *target* level?                          | `role_level_skills` for `target_level_id` minus profile (and minus skills expected to be acquired mid-path) | Stages from catalog + explicit gap skills not covered by catalog stages                        |


**Must-have vs nice-to-have:** Only `importance = core` skills block “ready to start”; missing nice-to-have skills inform copy and optional milestones, not hard gates.

Example: User on SDE-2 path to Staff. Has 3/4 **core** skills for SDE-2 start level, missing `system_design`. Roadmap **prepends or emphasizes** system design before Stage 1 objectives — even though the catalog stage text is generic.

#### 4. Roadmap personalization: catalog skeleton + skill flavor

**Today:** Selecting a trajectory copies fixed `document.stages[]`, milestones, and `skills_to_acquire` verbatim into `trajectory_stages` / `trajectory_skills`.

**Target:** Keep the catalog as the **skeleton** (stage order, objectives, typical timeline, milestones narrative). Layer **personalization** from skill assessment:

```
final_roadmap =
  catalog.stages[]                    -- structure, objectives, duration bands
  + current_readiness_gaps[]          -- missing core for start level → early focus
  + transition_gaps[]                 -- target level cores not in catalog stages
  + reorder/prioritize stage skills   -- bump skills user lacks; deprioritize acquired
  + milestone emphasis                -- optional text tweaks, not full LLM rewrite v1
```


| Layer                   | Fixed from catalog | Personalized from skills                                    |
| ----------------------- | ------------------ | ----------------------------------------------------------- |
| Stage count & titles    | Yes                | Rarely                                                      |
| Objectives / milestones | Base text          | Highlight gaps user cares about                             |
| `skills_to_acquire`     | Catalog list       | Merge + sort: missing **core** first; mark acquired as done |
| Duration                | Catalog bands      | Optional stretch if many core gaps at start                 |


This gives a **shared canonical path** (editorial quality, comparability across users) with a **per-user flavor** (what to focus on first).

#### 5. Fallback and generated trajectories

When catalog + movement filter returns nothing useful and LLM generates a path (`is_generated=true`), skills **still apply**:

- **Input to generate:** profile skills + resolved levels + movement type → richer document than query-string RAG today
- **After generate:** normalize generated `key_skills` / `skills_to_acquire` to `skills.key` where possible
- **Personalization:** same readiness + gap overlay as catalog paths — generated skeleton is not exempt

Stubs (no catalog id) can still show **skill-only roadmap slice**: “Based on your gaps for [target level], focus on: …” until a real trajectory is linked.

#### 6. Where this lives (implementation sketch)


| Step                                                                    | Module / table                                                                |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Load `role_level_skills`                                                | Taxonomy DB or AI mirror                                                      |
| `resolve_role_with_skills(title, skills, years) → level_id, confidence` | New: `role_resolution.py` (or extend taxonomy loader)                         |
| `assess_readiness(profile, start_level, target_level)`                  | New: `skill_readiness.py`                                                     |
| `personalize_stages(catalog_doc, readiness)`                            | Extend: `bff_trajectory_catalog.map_catalog_document_to_milestones_payload()` |
| Persist personalized skills                                             | Existing: `trajectory_skills` with status `pending` / `acquired`              |


#### Phased work (skills)


| Phase  | Work                                                                                      |
| ------ | ----------------------------------------------------------------------------------------- |
| **S0** | Seed `role_level_skills` for IC + EM tracks; normalize catalog JSON skills → `skills.key` |
| **S1** | Soft role score for tie-break when alias lookup ambiguous                                 |
| **S2** | Skill overlap leg in path card rerank                                                     |
| **S3** | Readiness buckets → personalized milestone/skill payload on generate-milestones           |
| **S4** | Pass skills + levels into LLM fallback generate; normalize output skills                  |


See [data model — movement + skills](./data-model-skills-roles-trajectories.md#skills-in-matching-and-roadmap).

### LLM fallback when taxonomy or catalog has no good match

#### What exists today


| Layer                                                          | LLM fallback? | What actually happens                                                                                                                                                                                                                                           |
| -------------------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RAG API** (`POST /trajectories/rag`)                         | **Yes**       | **Lexical-only** retrieval (`fetch_trajectory_search` — FTS/ILIKE/trgm, **not** dense). Empty/weak rank → dedup by `rag_query_fingerprint` → `generate_trajectory_document()` → upsert catalog with `is_generated=true` → LLM answer. Reused on repeat queries. |
| **Product path cards** (`/internal/trajectory/generate-paths`) | **No**        | Hybrid retrieval (lexical + dense) → `paths_from_catalog_slice()` (any catalog rows) → **hardcoded stubs** (no `catalogTrajectoryId`).                                                                                                                          |
| **Milestones** (`/internal/trajectory/generate-milestones`)    | **No**        | Map catalog JSON or Node `**persistStubMilestones()`** (generic Foundation stage).                                                                                                                                                                              |
| **Taxonomy**                                                   | **No**        | Not implemented; no alias or new-role LLM path.                                                                                                                                                                                                                 |
| **Node when AI offline**                                       | **No**        | Local stub paths in `trajectory-job-processor.ts`.                                                                                                                                                                                                              |


**RAG is not part of the product UX.** Frontend and Node backend never call `/trajectories/rag`. It is exposed on the AI service only (`dev-ai.lyftrr.ai`, local `:8000`, curl/docs in `apps/AI/README.md`). Celery handles async `POST /trajectories/rag/jobs`.

**Product flow always has a fallback** (catalog slice or stubs), but it is **deterministic** — not LLM generate-and-reuse.

LLM generation lives in `apps/AI/app/services/trajectory_generation.py`, invoked only from `rag_execute.py` — **not wired to the BFF / user trajectory flow**.

RAG reuse: `fetch_generated_by_rag_fingerprint()` in `trajectory_retrieval.py` loads prior generated rows by normalized query fingerprint.

**Side effect:** RAG-generated rows land in the same `career_trajectories` table (with embeddings). Product hybrid search *could* retrieve them later, but nothing in the user journey triggers RAG today.

#### Gaps vs desired behavior

1. **Product UX** never triggers LLM catalog generation when retrieval + movement filter return nothing useful.
2. **Generated trajectories** from RAG are not linked to profile snapshots or taxonomy `level_id`s — reuse is query-string dedup only.
3. **Taxonomy miss** (unknown role text): no LLM to propose alias on nearest level or draft a new `level_id` for editorial review.
4. **Weak match** (low score but non-empty): product path does not apply a rank gate + generate branch like RAG’s `trajectory_rag_min_rank`.

#### Proposed fallback (future)

```mermaid
flowchart TD
  P[Profile + taxonomy lookup] --> T{levels resolved?}
  T -->|no| TL[LLM taxonomy assist]
  TL --> A[Suggest alias on nearest level OR flag new role for review]
  T -->|yes| M[classify movement + filter catalog]
  M --> C{good matches?}
  C -->|yes| H[Hybrid rank → top 4]
  C -->|no| G[LLM generate_trajectory_document from profile + movement + near misses]
  G --> U[Upsert catalog is_generated + link level_ids + profile fingerprint]
  U --> H
  A --> M
```




| Step                         | Behavior                                                                                                                                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Taxonomy miss**            | LLM sees top-N lexical/dense near matches + profile; output: `{ action: "add_alias", level_id, alias }` or `{ action: "propose_level", track_id, canonical_title, aliases[] }` — **human or async job commits to taxonomy**, not silent prod write in v1.      |
| **Catalog miss / weak rank** | Same `generate_trajectory_document()` as RAG, but input = structured profile + resolved levels + movement type; persist with `is_generated=true`, `start_level_id` / `target_level_id`, optional profile fingerprint; **return as path card** in product flow. |
| **Reuse**                    | Before generate: check fingerprint / `(start_level_id, target_level_id, movement, industry)` dedup; after generate: embed + index like `trajectory_persist.upsert_trajectory_document`.                                                                        |


Wire generate branch into `generate_path_cards_for_profile()` after movement filter, not only RAG.

#### Recommended work items

- [ ] Expose rank gate on BFF path retrieval (reuse `trajectory_rag_min_rank` or profile-specific threshold)
- [ ] Call `generate_trajectory_document()` from BFF when filtered set is empty or below threshold
- [ ] Link generated rows to taxonomy `level_id`s on upsert
- [ ] Taxonomy assist endpoint or internal job: LLM alias proposal from near matches (editorial queue, no auto-merge v1)
- [ ] Dedup key for product-generated paths (not only RAG query fingerprint)

### Phased rollout


| Phase             | Work                                                                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **T0**            | Define schema (A or B); seed product IC track (SDE-1 … Staff/Principal) + EM track                                                                                               |
| **T1**            | Taxonomy loader + exact alias lookup + query expansion for FTS/ILIKE                                                                                                             |
| **T2**            | Remove hardcoded blocks from `query_normalize.py`; keep string normalization only                                                                                                |
| **T3**            | Backfill `start_level_id` / `target_level_id` on catalog; add level-aware filter/rerank in `retrieve_merged_paths`                                                               |
| **S0–S4**         | Skills soft signal: `role_level_skills`, readiness, roadmap personalization, LLM fallback input (see [Skills as soft signal](#skills-as-soft-signal-roles-matching-and-roadmap)) |
| **T4**            | RRF fusion instead of `max(lexical, dense)`; retrieval eval set                                                                                                                  |
| **T5 (optional)** | Fine-tune SPLADE/BGE-M3 sparse on taxonomy-enriched blobs; sparse leg learns expansions taxonomy already defines                                                                 |


### SPLADE / learned sparse (later)

Off-the-shelf SPLADE does **not** replace level ordinals — it learns token co-occurrence, not “SDE-1 is step 1 of 6.” Taxonomy still owns **progression rules**; SPLADE can own **fuzzy lexical matching** once fine-tuned on career corpus. Hybrid stack becomes: **taxonomy (levels + aliases) + sparse (SPLADE) + dense (embeddings) + RRF**.

### Recommended work items

- [ ] Add `apps/AI/taxonomy/` or `infra/sql/006_role_taxonomy.sql` with schema above
- [ ] Seed `product_ic_eng` ladder: SDE-1 (ord 1) … SDE-4 / Staff (ord 4+) with India aliases
- [ ] Implement `taxonomy/loader.py` + `lookup_level(text) → level_id | null` (exact alias only in v1)
- [ ] Document eval queries in `apps/AI/tests/` (include SDE-1→SDE-4, SDE-1→EM, lateral moves)
- [ ] Migrate alias groups out of `query_normalize.py`
- [ ] Backfill catalog `start_level_id` / `target_level_id`
- [ ] Add `classify_movement()` + vertical vs horizontal filter/rank in `retrieve_merged_paths`
- [ ] Measure retrieval@k before/after; RRF vs max-score ablation
- [ ] (Later) SPLADE/BGE-M3 fine-tune on taxonomy-enriched index text

Key files:

- `apps/AI/app/services/query_normalize.py` — **shrink to normalization only**
- `apps/AI/app/services/bff_trajectory_catalog.py` — add level filter/rerank
- `apps/AI/app/services/trajectory_retrieval.py` — lexical pipeline
- `apps/AI/app/services/trajectory_persist.py` — `build_search_blob()` + taxonomy IDs on upsert
- **New:** `apps/AI/app/services/taxonomy/` or `apps/AI/taxonomy/v1/*.yaml`

### Related: dense vs SPLADE (reference)

Hybrid architecture stays. Learned sparse (SPLADE) is a **future lexical leg upgrade**, not a substitute for level ordinals. See team discussion: taxonomy owns aliases + progression; embeddings own paraphrase; SPLADE (fine-tuned) may reduce taxonomy expansion surface for ambiguous wording.

---

## Future work: breaking the monolith (recommended phases)

Phases are ordered to minimize risk. Each phase should be deployable on its own.

### Phase 0 — Document & measure (now)

- [x] Capture this decision in `docs/improvements.md`
- [ ] Add basic metrics: job queue depth, job duration p95, AI HTTP latency, worker failures
- [ ] Alert on: Redis down, AI service 5xx, job backlog age

### Phase 1 — Split Node worker into a dedicated process (lowest risk)

**Goal:** Same codebase, two entrypoints — API-only and worker-only.


| Task                                                        | Notes                                                                        |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Add `apps/backend/src/worker.ts` (or `src/index.worker.ts`) | Boots only `startTrajectoryWorker()` + minimal health, no Express            |
| Gate worker in `index.ts`                                   | e.g. `RUN_TRAJECTORY_WORKER=false` on API replicas                           |
| Docker Compose / deploy                                     | New service `backend-worker` sharing image with `backend`, different command |
| Scale independently                                         | e.g. 3× API, 2× worker                                                       |


**No contract changes** — still BullMQ + Redis + same job payload.

Suggested env:

```bash
# API replica
RUN_TRAJECTORY_WORKER=false

# Worker replica
RUN_HTTP_SERVER=false
RUN_TRAJECTORY_WORKER=true
```

### Phase 2 — Harden the job contract


| Task                                                    | Notes                                                                            |
| ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Idempotency keys on `enqueueTrajectoryJob`              | Avoid duplicate paths if client retries `POST /generate`                         |
| Increase `attempts` + backoff for transient AI failures | Today `attempts: 1`                                                              |
| Dead-letter / failed job visibility                     | Bull Board + structured logs + optional `trajectory_generation_jobs` status sync |
| Job deadline alignment                                  | `TRAJECTORY_JOB_DEADLINE_MS` vs FastAPI timeouts documented in one place         |


### Phase 3 — Scale AI service separately


| Task                                             | Notes                                                             |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| Horizontal FastAPI replicas behind load balancer | Stateless except Postgres pool                                    |
| Connection pooling                               | PgBouncer or pool limits per AI replica                           |
| Rate limiting / circuit breaker in Node          | Protect AI when catalog or Vertex is slow                         |
| Optional: move resume parsing to FastAPI         | Single AI entrypoint; only if ops team prefers one Python surface |


### Phase 4 — Domain boundaries (optional, larger refactor)

Only if product complexity justifies it:


| Boundary                  | Direction                                                            |
| ------------------------- | -------------------------------------------------------------------- |
| **Trajectory domain**     | Extract to `trajectory-service` (still Node or Python — team choice) |
| **Catalog / RAG domain**  | Keep or expand `apps/AI`                                             |
| **User / auth / billing** | Remain in core API                                                   |


Criteria to start Phase 4:

- Multiple teams owning different release cycles
- Trajectory logic exceeds ~N KLOC or test surface in backend
- Need different SLOs (e.g. AI 99% vs API 99.9%)

### Phase 5 — Wire RAG into product (feature, not infra)

Not monolith-breaking, but completes the AI story:

- [ ] Frontend or Node BFF routes for RAG (today: FastAPI-only)
- [ ] Decide sync vs Celery for UX (streaming answer vs poll)
- [ ] Auth model for public RAG vs internal catalog generation

---

## Anti-patterns to avoid

1. **Removing the queue and blocking HTTP** — regress UX and timeout behavior.
2. **Running multiple workers per job type without Redis** — in-memory background tasks do not survive restarts or scale horizontally.
3. **Calling FastAPI from the frontend** — bypasses auth, couples client to internal AI API, exposes keys.
4. **Merging BullMQ and Celery** — different owners and failure modes; unify only with clear ops story.
5. **Treating FastAPI as a generic “agent”** — today it is retrieval + pipelines; if true agentic behavior is needed, design explicitly (tools, state, tracing).
6. **Hardcoding role titles or synonyms in code** — use isolated taxonomy + catalog level IDs; optional fine-tuned SPLADE later for sparse leg only.
7. **Embedding level ordinals in catalog JSON only** — progression belongs in taxonomy `role_levels.ordinal`, referenced by FK.
8. **Cross-track equivalence or resolution pipelines in v1** — defer `level_equivalence` and multi-step disambiguation; exact alias + hybrid fallback is enough to start.

---

## Related reading

- [Skills, roles & trajectories data model](./data-model-skills-roles-trajectories.md)
- [Skill ↔ trajectory gaps](./skill-trajectory-gaps.md) — what's built vs proposed (S0–S4)
- Incremental DDL: `infra/sql/008_taxonomy_and_trajectory_skill_links.sql`
- AI service: `apps/AI/README.md`
- Docker profiles (web vs ai): `infra/docker-compose.yml`
- Trajectory job processor: `apps/backend/src/services/trajectory-job-processor.ts`
- Internal AI routes: `apps/AI/app/routers/internal_trajectory.py`
- Lexical query expansion (debt): `apps/AI/app/services/query_normalize.py`

---

## Revision log


| Date       | Change                                                                                       |
| ---------- | -------------------------------------------------------------------------------------------- |
| 2026-05-25 | Initial doc: BullMQ co-location decision, AI service split, phased monolith breakup          |
| 2026-05-25 | Added lexical search debt: no hardcoded title/synonym rules; taxonomy + catalog + embeddings |
| 2026-05-25 | Taxonomy-first hybrid plan: isolated data model, level ordinals, SPLADE deferred             |
| 2026-05-25 | Simplified taxonomy v1: drop level_equivalence and role_resolution pipeline                  |
| 2026-05-25 | Movement classification: vertical (superset OK) vs horizontal (strict target track)          |
| 2026-05-25 | Document LLM fallback: exists in RAG only; product + taxonomy gaps                           |
| 2026-05-25 | Clarify RAG unused in product; lexical-only retrieval in RAG vs hybrid in BFF                |
| 2026-05-26 | Skills as soft signal: role resolution, readiness, roadmap personalization, fallback         |


