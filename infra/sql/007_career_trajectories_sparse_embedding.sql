-- SPLADE sparse vectors for learned lexical retrieval (requires pgvector with sparsevec).
-- Apply after 006_role_taxonomy.sql. Safe to run when extension lacks sparsevec (no-op with notice).

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type WHERE typname = 'sparsevec'
  ) THEN
    ALTER TABLE career_trajectories
      ADD COLUMN IF NOT EXISTS sparse_embedding sparsevec(30522);

    DROP INDEX IF EXISTS idx_career_trajectories_sparse_hnsw;
    CREATE INDEX IF NOT EXISTS idx_career_trajectories_sparse_hnsw
      ON career_trajectories
      USING hnsw (sparse_embedding sparsevec_cosine_ops);
  ELSE
    RAISE NOTICE 'sparsevec type unavailable — skip sparse_embedding column (upgrade pgvector)';
  END IF;
END
$migration$;
