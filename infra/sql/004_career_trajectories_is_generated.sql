-- Flags catalog rows created on-the-fly by /trajectories/rag when retrieval is empty.
-- Apply after 002_career_trajectories.sql.

ALTER TABLE career_trajectories
  ADD COLUMN IF NOT EXISTS is_generated BOOLEAN NOT NULL DEFAULT false;
