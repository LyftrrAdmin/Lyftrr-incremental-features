-- Speed up title ILIKE / pg_trgm % matches (search uses title % query).
-- Apply after 002_career_trajectories.sql (requires pg_trgm).

CREATE INDEX IF NOT EXISTS idx_career_trajectories_title_trgm
  ON career_trajectories USING gin (title gin_trgm_ops);
