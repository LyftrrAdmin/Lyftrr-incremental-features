# Trajectory lexical retrieval

Overview of how career trajectory rows are indexed and retrieved without dense embeddings. Dense ANN and hybrid fusion are documented inline in code (`embedding_retrieval.py`, `hybrid_retrieve.py`, `bff_trajectory_catalog.py`).

## Indexed text (`search_tsv`)

On upsert/seed, `trajectory_persist.build_search_blob()` concatenates:

- title, subtitle, `embedding_text`, `search_keywords`, tags
- start/target role titles and `alternate_titles`, stage text
- canonical titles and aliases from resolved `start_level_id` / `target_level_id` (taxonomy)

Postgres stores `search_tsv = to_tsvector('english', search_blob)` (see `infra/sql/002_career_trajectories.sql`).

## Query-time pipeline (`trajectory_retrieval.fetch_trajectory_search`)

1. **Normalize / expand** — `query_normalize.augment_query_for_retrieval()` delegates to `taxonomy.loader.expand_aliases_for_text()` for FTS tokens and ILIKE patterns (replaces legacy SDE/EM hardcoded lists).
2. **SQL candidate pull** — cap from `search_candidate_cap` (config):
   - `websearch_to_tsquery` + `ts_rank_cd` on `search_tsv`
   - `ILIKE ANY` on titles and alias arrays
   - `pg_trgm` word similarity (`003_career_trajectories_title_trgm.sql`)
   - Optional filters: `industry`, `transition_type`, `career_stage`, tags
3. **Rerank** — `fuzzy_rank.trajectory_fuzzy_best_score` (rapidfuzz WRatio) on titles, aliases, key skills.

RAG calls this module with `include_embedding_text=True` and may apply `trajectory_rag_min_rank` before LLM generation.

## BFF product path (lexical + dense [+ sparse])

`bff_trajectory_catalog.retrieve_merged_paths()`:

1. `resolve_profile_roles` + `classify_movement`
2. Lexical search with taxonomy ILIKE patterns and inferred `transition_type`
3. Dense ANN when embeddings configured
4. Optional SPLADE leg when `SPLADE_ENABLED=1` (migration 007)
5. RRF merge (`hybrid_retrieve.rrf_merge`, `RETRIEVAL_RRF_K`)
6. `filter_catalog_by_movement` then profile-fit scoring

## Taxonomy

- Seed file: `taxonomy/v1/taxonomy.json`
- Tables: `infra/sql/006_role_taxonomy.sql` (`role_tracks`, `role_levels`, `role_aliases`)
- Loader: `app/services/taxonomy/loader.py`
- Seed script: `scripts/seed_role_taxonomy.py`
- Backfill level IDs: `python -m scripts.backfill_trajectory_level_ids` (dry run) / `python -m scripts.backfill_trajectory_level_ids --apply` (write)

## Planned / tiered enhancements

| Tier | Enhancement |
|------|-------------|
| T4 | RRF replaces max(lexical, dense); BFF LLM fallback after movement-filtered miss |
| T5 | SPLADE sparsevec + third RRF leg; eval gate on `tests/fixtures/retrieval_eval_queries.json` |

## Settings (`.env.example`)

- `TAXONOMY_SOURCE` — `postgres` (default) or `json`
- `TAXONOMY_JSON_PATH` — override path to taxonomy JSON
- `search_candidate_cap`, `trajectory_rag_min_rank`, `trajectory_bff_min_rank`
- `RETRIEVAL_RRF_K`, `TRAJECTORY_BFF_LLM_FALLBACK`, `SPLADE_*`

## File map

| File | Role |
|------|------|
| `trajectory_persist.py` | `build_search_blob`, upsert |
| `trajectory_retrieval.py` | Lexical search + fuzzy rerank |
| `query_normalize.py` | Query expansion + RAG fingerprint |
| `taxonomy/loader.py` | Alias lookup, expansion |
| `movement_classify.py` | Movement filters |
| `bff_trajectory_catalog.py` | Product retrieval orchestration |
