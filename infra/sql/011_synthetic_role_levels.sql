-- Synthetic taxonomy rows: LLM-generated levels for roles outside the curated
-- taxonomy. Flagged so resolution can reach them by exact alias only, never by
-- skills ranking or fuzzy match -- a synthetic level must never win a curated
-- user's resolution. Apply after 010_role_taxonomy_version.sql.
--
-- Why the flag exists, for whoever reads role_levels next: these rows are real
-- taxonomy rows in every respect except reachability. Everything downstream
-- (session planner, BARS anchors, scoring, user_skills) treats them as ordinary
-- levels, which is the point. What keeps them safe is that the loader excludes
-- them from the suffix-stripped alias base index and the resolver excludes them
-- from skills ranking, so the only ways in are an exact normalized alias hit and
-- level_id hydration. Dropping either exclusion silently changes resolution for
-- users who already resolve correctly today; see
-- apps/AI/tests/test_role_synthesis_isolation.py, which fails when it happens.

ALTER TABLE role_tracks
  ADD COLUMN IF NOT EXISTS is_synthetic BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE role_levels
  ADD COLUMN IF NOT EXISTS is_synthetic BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_role_levels_synthetic
  ON role_levels (is_synthetic) WHERE is_synthetic;

-- One row per normalized title ever synthesized. The unique key is the
-- idempotence guarantee and the concurrency guard, not an optimization.
CREATE TABLE IF NOT EXISTS role_level_synthesis (
  normalized_title TEXT PRIMARY KEY,
  level_id         TEXT NOT NULL REFERENCES role_levels(level_id) ON DELETE CASCADE,
  raw_title        TEXT NOT NULL,
  model            TEXT NOT NULL,
  prompt_version   TEXT NOT NULL,
  raw_response     JSONB,
  status           TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'promoted', 'rejected')),
  synthesized_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_role_level_synthesis_status
  ON role_level_synthesis (status);

-- No `source` column is added anywhere: role_level_skills.source (008) and
-- role_aliases.source (010) already exist with a 'seed' default, so writing
-- 'llm_synthesis' into them needs no DDL.
