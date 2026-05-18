-- Align ``embedding`` with production Gemini / config (default 768 for text-embedding-004).
-- pgvector >= 0.5: HNSW + ``vector_cosine_ops`` matches query operator ``<=>`` (cosine distance).
--
-- If you change ``GEMINI_EMBEDDING_DIMENSION`` away from 768, edit this migration (or add a
-- follow-up) so ``vector(N)`` matches ``apps/AI`` settings — see ``apps/AI/.env.example``.
--
-- Apply after 002_career_trajectories.sql. Idempotent for databases already at vector(768).

DROP INDEX IF EXISTS idx_career_trajectories_embedding_hnsw;

DO $migration$
DECLARE
  coltyp text;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod) INTO coltyp
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'career_trajectories'
    AND a.attname = 'embedding'
    AND NOT a.attisdropped;
  IF coltyp IS NULL THEN
    RAISE NOTICE 'career_trajectories.embedding missing; apply 002 first';
    RETURN;
  END IF;
  IF coltyp <> 'vector(768)' THEN
    RAISE NOTICE 'embedding column is % — clearing vectors and converting to vector(768)', coltyp;
    UPDATE career_trajectories SET embedding = NULL;
    ALTER TABLE career_trajectories ALTER COLUMN embedding TYPE vector(768);
  END IF;
END
$migration$;

CREATE INDEX IF NOT EXISTS idx_career_trajectories_embedding_hnsw
  ON career_trajectories
  USING hnsw (embedding vector_cosine_ops);
