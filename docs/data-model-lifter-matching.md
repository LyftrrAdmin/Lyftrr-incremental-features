# Data model: Lifter matching / recommendation engine

**Status:** Design (greenfield — not yet built)
**Last updated:** 2026-06-13
**Related:** [Skills, roles & trajectories data model](./data-model-skills-roles-trajectories.md), [Reputation & reliability data model](./data-model-reputation-reliability.md), [Architecture improvements](./improvements.md)

---

## Why this doc

A Riser walks a roadmap (`trajectory_stages → trajectory_milestones`), and milestones imply **skill gaps**. When a Riser wants help with a milestone — or explicitly asks for a skill — the platform should recommend **Lifters who can actually teach that skill**, ranked by how well they fit the Riser's journey and how trustworthy they are.

This is the recommendation engine. It sits on top of three things defined elsewhere:

- **Skills normalization + taxonomy** — [skills-trajectory doc](./data-model-skills-roles-trajectories.md): skills resolved to `skills.key`, `role_level_skills` per level, `role_tracks` / `role_levels` (with `ordinal`) / `role_aliases`, and a milestone↔skill link. **This doc assumes that target state exists.**
- **Reputation + reliability** — [reputation doc](./data-model-reputation-reliability.md): `user_reputation` (per `(user_id, role)`).
- **Lifter profile** — expertise, service offerings, verification.

### Design constraints (decided 2026-06-13)

1. **Exact skill matching must be guaranteed** for a concrete gap. Requested skills are a **hard filter**, never a soft signal that can be diluted.
2. **Simple, standard, Node-implementable.** Implementers are not ML specialists. v1 uses no ML — plain SQL + a weighted sort in JS.
3. **Region is deferred to v2** (no location field exists today; only Lifters have a `timezone`).
4. **Real-time, on demand** — ranked at query time for *this* milestone/skill, not a standing pairwise table.

---

## Phased plan

| Phase | Mechanism | When |
|-------|-----------|------|
| **v1** | Structured exact: coverage-tiered skill match + taxonomy `journey_fit` + live reputation/reliability overlay. No ML, no embeddings. | Now |
| **v1.1** | Embeddings (pgvector): semantic similarity *within* coverage tiers + graceful fallback when the exact pool is thin. | Next |
| **v2** | Factorization: content-skill MF; and collaborative MF (hybrid FM with side-features) once interaction data accrues. Region signal. | **Only if** v1/v1.1 accuracy proves insufficient on eval |

Each phase is additive — later phases layer onto the v1 score without changing the serving path or the exactness guarantee.

---

## v1 — Structured exact matching

### The score

Two steps. **Tier by exact coverage first, score within the tier** — so exactness is never traded away.

**Step 1 — coverage tiers (the exactness guarantee).** Group candidates by how many of the requested gap skills they cover: full coverage (*all* requested skills) ranks above partial, above single. A 3★ Lifter covering all 3 gap skills always outranks a 5★ Lifter covering only 2 — correct for a gap-filling tool.

**Step 2 — weighted score within a tier (0–100):**

```
score = 100 * (  w_skill   · skill_coverage      // importance/proficiency-weighted overlap
               + w_journey · journey_fit          // 0–1, from taxonomy (below)
               + w_rep     · reputation_score/100 // user_reputation (lifter role) — joined live
               + w_rel     · reliability_score/100 )
        + tie-breaks (availability overlap, price-in-range, recency)

defaults:  w_skill 0.40 · w_journey 0.25 · w_rep 0.20 · w_rel 0.15
```

`final_sort = (coverage_tier DESC, score DESC)`.

**Cold-start Lifter** (no `user_reputation` row): redistribute `w_rep + w_rel` into `w_skill + w_journey` and tag the card "New," so newcomers are not zero'd out.

### `journey_fit` — pure taxonomy, no ML

Every role resolves (via `role_aliases`) to a `role_levels` row with a `track_id` and an integer `ordinal` (1 = most junior). The Riser has `current` and `target` `(track, ordinal)`; each candidate Lifter's `current_role` resolves to its own `(track, ordinal)`. `journey_fit` asks *"has this Lifter actually been where the Riser is going?"*:

```
journey_fit(lifter, riser):                          # vertical move (same-track climb)
  if lifter.track == riser.target.track:
      if   lifter.ordinal >= riser.target.ordinal:  1.0   # reached/passed the target — has walked it
      elif lifter.ordinal >  riser.current.ordinal: 0.6   # ahead of the Riser, not yet at target
      else:                                         0.2
  elif lifter.track == riser.current.track:         0.4   # shares the Riser's origin (matters for pivots)
  else:                                             0.1   # unrelated ladder
```

For a **horizontal** move (e.g. SDE→PM — different `track_id`, per the movement classification in the skills-trajectory doc), the rule flips to favor Lifters in the **target** track.

**Worked example.** Riser at **SDE-2** (`product_ic_eng`, ord 2) targeting **Staff** (`product_ic_eng`, ord 4), gap = `{system_design, distributed_systems}`:

| Lifter | Role | Coverage | journey_fit | Result |
|--------|------|----------|-------------|--------|
| A | Staff Eng (IC, ord 4) | 2/2 | same track, ord ≥ target → **1.0** | top |
| B | Senior SDE (IC, ord 3) | 1/2 | same track, ahead but below target → 0.6 | mid |
| C | Engineering Manager (mgmt track) | 1/2 | different track → **0.1** | demoted |

Skill-match alone would surface the Engineering Manager (C *does* have `system_design`), but the Riser is climbing the **IC** ladder to Staff — `journey_fit` correctly demotes C. Taxonomy ordinals do this with no embeddings.

### Inputs / triggers

```
recommendLifters(riserId, { milestoneId? | skillKeys? }):
  1. resolve target skill keys   ← milestone↔skill link (milestoneId), or explicit skillKeys request
  2. build need context          ← target keys + gap (target-level role_level_skills − current skills)
                                    + Riser current/target (track, ordinal)
  3. candidate generation        ← see query below (exact containment + eligibility)
  4. score + tier                ← reputation/reliability joined live from user_reputation
  5. return top N + explanation  ← "Has both skills · Staff in your target track · 4.8★ · 96% reliable"
```

### Candidate generation (exact, SQL)

```sql
-- gap skills e.g. ('system_design','distributed_systems')
SELECT ls.lifter_id,
       COUNT(*) FILTER (WHERE ls.skill_key = ANY($1)) AS covered
FROM lifter_skills ls
JOIN users u   ON u.id = ls.lifter_id
JOIN verification_status v ON v.user_id = u.id AND v.status = 'approved'
WHERE ls.skill_key = ANY($1)              -- ← exact, guaranteed; aliases resolved to keys upstream
  AND u.id <> $2                          -- not the Riser
  AND EXISTS (SELECT 1 FROM service_offerings so
              WHERE so.lifter_id = u.id AND so.is_active)
GROUP BY ls.lifter_id;
-- require ALL gap skills: add  HAVING COUNT(*) FILTER (WHERE ls.skill_key = ANY($1)) = array_length($1,1)
```

Coverage, `journey_fit`, and the reputation join are computed over this exact set; results are tiered and scored in the service layer.

### v1 data model

The only new structure v1 needs (everything else is assumed from the related docs):

```sql
-- normalized Lifter expertise → skill keys, for exact containment + fast candidate gen
CREATE TABLE lifter_skills (
  lifter_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_key   TEXT NOT NULL REFERENCES skills(key),
  proficiency TEXT NOT NULL DEFAULT 'intermediate',   -- entry | intermediate | advanced
  PRIMARY KEY (lifter_id, skill_key)
);
CREATE INDEX idx_lifter_skills_skill ON lifter_skills(skill_key);   -- candidate gen by skill
```

Populated from the (normalized) `profiles.expertise_areas` whenever a Lifter edits expertise. The Lifter's resolved `level_id` is cached on the profile (or resolved at request time) — same role-resolution mechanism the trajectory engine uses.

**Assumed present** (defined in related docs, not built here): `skills.key` normalization, `role_level_skills`, `role_tracks`/`role_levels`/`role_aliases`, milestone↔skill link, `user_reputation`.

### v1 tuning surface

All config, no ML knowledge:

- the four weights (`w_skill … w_rel`) + tie-break nudges — in a constants file (e.g. `libs/constants/src/match-weights.ts`)
- `journey_fit` band values (1.0 / 0.6 / 0.4 / 0.2 / 0.1)
- top-N returned
- "require all" vs "rank by coverage" toggle

Validate by hand-labelling ~100 *(Riser need → good Lifter)* examples and checking the engine ranks them highly; nudge weights.

---

## v1.1 — Embeddings (semantic similarity + fallback)

Adds genuine *similarity* (so `react ≈ nextjs ≈ typescript`) and a graceful fallback, **layered on the exact spine — embeddings never gate, only rank/expand.** Still Node-implementable: an embedding is a black-box function call; nobody trains anything.

Three uses, all subordinate to exact coverage:

- **Within a coverage tier:** order by embedding cosine in addition to the v1 score (`+ w_dense · cosine`).
- **Fallback when the exact pool is empty/thin:** ANN-search `lifter_match_vectors` for nearest Lifters, label *"No exact match — closest in this area,"* sort strictly below any exact result.
- **Fuzzy/open requests:** a skill not in the catalog, or "help me with infra-ish stuff."

### Pipeline

```
PRECOMPUTE (job, on profile/expertise change + nightly safety):
  blob = expertise labels + resolved role/track + key achievements   // reputation excluded — volatile
  vec  = embed(blob)
  upsert lifter_match_vectors (lifter_id, vec, source_hash)          // skip if source_hash unchanged

QUERY TIME:
  need_vec = embed(target skills + gap skills + target role/track)   // cache per (milestone|skillset)
  within each coverage tier: score += w_dense · cosine(need_vec, lifter.vec)
  if exact pool < threshold:
      ANN: SELECT … ORDER BY embedding <=> need_vec LIMIT k          // labelled fallback, ranks below exact
```

### Data model

```sql
CREATE TABLE lifter_match_vectors (
  lifter_id   UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  embedding   vector(384),                 -- dim MUST match the chosen model
  source_hash TEXT NOT NULL,               -- skip re-embedding when inputs unchanged
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX lifter_vec_hnsw ON lifter_match_vectors
  USING hnsw (embedding vector_cosine_ops);   -- start m=16, ef_construction=200
```

### Packages (Node)

| Need | Package | Lang | Link |
|------|---------|------|------|
| Vector column type, `cosineDistance()`, HNSW index DSL | **drizzle-orm** ≥0.36 | Node | [vector search guide](https://orm.drizzle.team/docs/guides/vector-similarity-search) |
| Encode/serialize vectors for `pg` / store-fetch | **pgvector** (npm) | Node | [npmjs.com/package/pgvector](https://www.npmjs.com/package/pgvector) · [pgvector ext](https://github.com/pgvector/pgvector) |
| Local embeddings, no API key (`all-MiniLM-L6-v2`, 384-d) | **@huggingface/transformers** (Transformers.js v3; formerly `@xenova/transformers`) | Node | [model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) · `pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2')`, `{ pooling:'mean', normalize:true }` |
| API embeddings (alternative) | **openai** (`text-embedding-3-small`, 1536-d, supports `dimensions` to shrink) *or* reuse the AI service's existing provider (Vertex/Gemini) for the same vector space as trajectory embeddings | Node | [openai npm](https://www.npmjs.com/package/openai) |

**Recommendation:** if journey similarity via existing trajectory embeddings matters, reuse the AI service's provider so Lifters live in the same space. Otherwise `@huggingface/transformers` local is the zero-dependency default.

### Tuning surface (adds to v1)

- `w_dense` weight; fallback pool-size threshold
- HNSW `ef_search` (recall vs speed — raise if results feel thin); `m` / `ef_construction` only if recall is low
- which profile fields go into the embedding blob
- model + dimension (fixed once chosen)

Validate index recall by running the same queries against an **exact/flat** cosine (ground truth) and checking top-K overlap — the standard loop ([Neon](https://neon.com/docs/ai/ai-vector-search-optimization), [pgvector DBA guide](https://www.dbi-services.com/blog/pgvector-a-guide-for-dba-part-2-indexes-update-march-2026/)).

> ⚠️ **Gotchas:** Drizzle HNSW needs the explicit operator class, and `1 - cosineDistance` ordering can bypass the index — order by raw distance ([drizzle-orm-docs #436](https://github.com/drizzle-team/drizzle-orm-docs/issues/436), [drizzle-orm #5792](https://github.com/drizzle-team/drizzle-orm/issues/5792)). The query model and dimension **must** match the model the index was built with — you cannot mix embedding models in one column.

---

## v2 — Factorization (only if accuracy is low)

Triggered by eval, not by default. **This is the boundary where the work leaves Node.** The maintained, production-grade factorization libraries are Python; the Node MF packages are toy or abandoned (see table). The stack already runs a **Python FastAPI AI service + Celery** — so v2 belongs there as an **offline training job that writes factors to Postgres, which Node reads** exactly like v1.1 vectors. Node implementers never touch the ML.

Two distinct factorizations:

### Track A — Content-skill MF (alternative/upgrade to v1.1 embeddings)

Factorize the `user × skill` matrix (or `skill × skill` co-occurrence) to learn a latent skill space **from our own data** instead of a generic text model. No user cold-start: a new user = pooled factors of skills they already declared. Output latent vectors land in `lifter_match_vectors` and reuse the v1.1 serving path unchanged.

- Simplest, "anyone can run": **scikit-learn** `TruncatedSVD` / `NMF` on the sparse user×skill matrix (48 skills → tiny). [scikit-learn decomposition](https://scikit-learn.org/stable/modules/decomposition.html)
- Implicit-feedback flavour: **implicit** ALS treating skills as items. [github.com/benfred/implicit](https://github.com/benfred/implicit)

*When:* generic embeddings don't capture our domain's skill relationships well on eval.

### Track B — Collaborative MF (the "people like you" signal)

Factorize the `riser × lifter` interaction matrix — bookings, `would_request_again`, repeat sessions, completions (from [`session_feedback`](./data-model-reputation-reliability.md)). Weight events by strength. **Needs interaction volume**; classic CF-MF cold-starts badly, so use a **hybrid factorization with side-features** (skills, track, level as user/item metadata) so cold users/items fall back to features:

| Approach | Package | Lang | Note / Link |
|----------|---------|------|-------------|
| Hybrid MF with user/item metadata (cold-start safe) | **LightFM** | Python | canonical hybrid recommender; maintenance has slowed — pin a version. [github.com/lyst/lightfm](https://github.com/lyst/lightfm) |
| ALS / BPR on implicit feedback (fast, GPU, ANN) | **implicit** | Python | actively maintained; best for pure collaborative once data exists. [github.com/benfred/implicit](https://github.com/benfred/implicit) |
| Factorization Machines / FFM (features + interactions in one model) | **xLearn** | Python/CLI | fast, simple FM/FFM. [github.com/aksnzhy/xlearn](https://github.com/aksnzhy/xlearn) · alt: [pytorch-fm](https://github.com/rixwew/pytorch-fm) (2024), [fastFM](https://github.com/ibayer/fastFM) (sklearn API, ~2022) |
| Full research frameworks (many algos, eval harness) | **RecBole** / **LensKit** | Python | heavier; use if you want to benchmark several models. [RecBole](https://recbole.io/) · [LensKit](https://lenskit.org/) |

Blend into the existing score: `score += w_collab · collaborative_sim`, with `w_collab` rising from 0, weighted by per-user/item interaction confidence. The v1 exact spine and serving path are unchanged.

> **Node MF libraries — why we don't use them:** `likely` (SGD, slow), `matrix-factorization` (npm, last publish ~8 yrs ago), `You-Can-Not-Recommend` (ALS via native BLAS, niche/unmaintained), `collaborative-filter` / `recommender` (toy). None are production-grade. Keep factorization in the Python AI service. ([npm: matrix-factorization](https://www.npmjs.com/package/matrix-factorization), [likely](https://www.npmjs.com/package/likely))

### Also v2: region

Add a structured location to `profiles` for **both** roles (none exists today; only Lifters have a `timezone`), then a region-proximity term in the score. Deferred per the 2026-06-13 decision.

---

## Open questions

- **"Require all" vs "rank by coverage"** as the default when a Riser names 2–3 skills — product call. (Recommend: rank by coverage, surface full-coverage first.)
- **Single-skill milestones vs skill-group milestones** — does one milestone map to one skill or several? Drives whether coverage tiers are common or rare.
- **How senior is "too senior"** — should a VP outrank a Staff Eng for an SDE-2→Staff Riser, or do we cap journey_fit when the ordinal gap is very large (relatability)?
- **Surfacing** — is this a "recommended Lifters" rail on the milestone view, a search filter, or both?

---

## File reference (target)

| Concern | Path |
|---------|------|
| Lifter skill index (v1, new) | `apps/backend/src/db/schema/lifter-skills.ts` |
| Match service (v1 candidate-gen + scoring) | `apps/backend/src/services/lifter-match.service.ts` (new) |
| Match weights config | `libs/constants/src/match-weights.ts` |
| Lifter match vectors (v1.1, new) | `apps/backend/src/db/schema/lifter-match-vectors.ts` |
| Embedding precompute job (v1.1) | Node worker (BullMQ) or AI service endpoint |
| Factorization training (v2) | **Python AI service / Celery** (`apps/AI`) — writes factors to Postgres; Node reads |
| Taxonomy (tracks/levels/aliases) | per skills-trajectory doc |
| Reputation source | `user_reputation` (reputation doc) |

---

## Revision log

| Date | Change |
|------|--------|
| 2026-06-13 | Initial design: exact-first structured matching (v1), embeddings (v1.1), factorization (v2); region deferred |
| 2026-06-13 | Detailed v1.1 (pipeline, Node packages, tuning, gotchas) and v2 (content-skill MF + collaborative hybrid FM) with exact package links; v2 placed in the Python AI service (Node MF libs unsuitable) |
