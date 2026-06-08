-- Role taxonomy for career level intelligence and query alias expansion.
-- Apply after 002_career_trajectories.sql.

CREATE TABLE IF NOT EXISTS role_tracks (
  track_id     TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  industry     TEXT,
  function     TEXT
);

CREATE TABLE IF NOT EXISTS role_levels (
  level_id        TEXT PRIMARY KEY,
  track_id        TEXT NOT NULL REFERENCES role_tracks(track_id) ON DELETE CASCADE,
  ordinal         INTEGER NOT NULL,
  canonical_title TEXT NOT NULL,
  UNIQUE (track_id, ordinal)
);

CREATE TABLE IF NOT EXISTS role_aliases (
  alias_id           SERIAL PRIMARY KEY,
  level_id           TEXT NOT NULL REFERENCES role_levels(level_id) ON DELETE CASCADE,
  alias              TEXT NOT NULL,
  alias_normalized   TEXT NOT NULL,
  UNIQUE (level_id, alias_normalized)
);

CREATE INDEX IF NOT EXISTS idx_role_aliases_normalized
  ON role_aliases (alias_normalized);

ALTER TABLE career_trajectories
  ADD COLUMN IF NOT EXISTS start_level_id TEXT REFERENCES role_levels(level_id),
  ADD COLUMN IF NOT EXISTS target_level_id TEXT REFERENCES role_levels(level_id);

CREATE INDEX IF NOT EXISTS idx_career_trajectories_start_level
  ON career_trajectories (start_level_id);

CREATE INDEX IF NOT EXISTS idx_career_trajectories_target_level
  ON career_trajectories (target_level_id);
