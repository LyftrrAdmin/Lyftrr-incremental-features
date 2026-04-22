-- Career trajectory catalog for Lyftrr AI search / future RAG.
-- Requires: CREATE EXTENSION vector (see bootstrap-pgvector.sql).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS career_trajectories (
  trajectory_id TEXT PRIMARY KEY,
  version TEXT,
  title TEXT NOT NULL,
  subtitle TEXT,
  created_date DATE,
  last_updated DATE,
  data_confidence_score DOUBLE PRECISION,
  source_attribution TEXT[],
  tags TEXT[],
  industry TEXT,
  industry_sub_sector TEXT,
  function TEXT,
  function_specialization TEXT,
  transition_type TEXT,
  career_stage TEXT,
  difficulty TEXT,
  total_duration_months_min INTEGER,
  total_duration_months_max INTEGER,
  start_title TEXT,
  target_title TEXT,
  start_aliases TEXT[],
  target_aliases TEXT[],
  search_keywords TEXT[],
  embedding_text TEXT,
  document JSONB NOT NULL,
  search_tsv tsvector,
  embedding vector(1536)
);

CREATE INDEX IF NOT EXISTS idx_career_trajectories_search_tsv
  ON career_trajectories USING gin (search_tsv);

CREATE INDEX IF NOT EXISTS idx_career_trajectories_tags
  ON career_trajectories USING gin (tags);

CREATE INDEX IF NOT EXISTS idx_career_trajectories_document
  ON career_trajectories USING gin (document jsonb_path_ops);

CREATE INDEX IF NOT EXISTS idx_career_trajectories_start_title_trgm
  ON career_trajectories USING gin (start_title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_career_trajectories_target_title_trgm
  ON career_trajectories USING gin (target_title gin_trgm_ops);
