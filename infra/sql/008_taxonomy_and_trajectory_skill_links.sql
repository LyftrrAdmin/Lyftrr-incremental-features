-- Skills, role taxonomy, and trajectory link DDL (incremental).
--
-- Apply order (same Postgres database as backend + AI catalog):
--   1. bootstrap-pgvector.sql
--   2. 002_career_trajectories.sql
--   3. 003–005 career_trajectories indexes / is_generated / HNSW
--   4. backend migration 0008_skills_catalog.sql (skills table)
--   5. this file
--  Replaces: 006_taxonomy_and_trajectory_skill_links.sql (dormant scaffolding)
--
-- Design reference: docs/data-model-skills-roles-trajectories.md
--
-- Principles:
--   - Keep existing `skills`, `career_trajectories`, and user trajectory tables unchanged in shape.
--   - Add new role taxonomy tables.
--   - ALTER catalog + user tables with nullable FK columns (safe backfill later).
--   - Optional normalized overlay tables; `document` JSONB remains source of truth until backfill.

-- =============================================================================
-- 1. SKILLS CATALOG (existing — idempotent)
-- =============================================================================
-- Source: apps/backend/src/db/migrations/0008_skills_catalog.sql
-- Owner: Node backend (@lyftrr/constants SKILLS seed)

CREATE TABLE IF NOT EXISTS skills (
  key         TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  category    TEXT NOT NULL,
  aliases     JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT skills_category_check
    CHECK (category IN ('technical', 'leadership', 'domain', 'soft'))
);

CREATE TABLE IF NOT EXISTS skills_catalog_meta (
  id             INTEGER PRIMARY KEY DEFAULT 1,
  version        INTEGER NOT NULL DEFAULT 1,
  source         TEXT,
  last_synced_at TIMESTAMPTZ,
  CONSTRAINT skills_catalog_meta_singleton CHECK (id = 1)
);

CREATE INDEX IF NOT EXISTS idx_skills_category_active
  ON skills (category)
  WHERE is_active = true;

-- =============================================================================
-- 2. ROLE TAXONOMY (new)
-- =============================================================================
-- Owner: AI service (loaded at runtime; seed from apps/AI/taxonomy/v1/)
-- Skills link via role_level_skills → skills.key

CREATE TABLE IF NOT EXISTS role_tracks (
  track_id     TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  industry     TEXT,
  function     TEXT,
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS role_levels (
  level_id         TEXT PRIMARY KEY,
  track_id         TEXT NOT NULL REFERENCES role_tracks (track_id) ON DELETE RESTRICT,
  ordinal          INTEGER NOT NULL,
  canonical_title  TEXT NOT NULL,
  short_label      TEXT,
  is_active        BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT role_levels_track_ordinal_unique UNIQUE (track_id, ordinal),
  CONSTRAINT role_levels_ordinal_positive CHECK (ordinal >= 1)
);

CREATE INDEX IF NOT EXISTS idx_role_levels_track_ordinal
  ON role_levels (track_id, ordinal);

CREATE TABLE IF NOT EXISTS role_aliases (
  alias_id          SERIAL PRIMARY KEY,
  level_id          TEXT NOT NULL REFERENCES role_levels (level_id) ON DELETE CASCADE,
  alias             TEXT NOT NULL,
  alias_normalized  TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT role_aliases_level_alias_unique UNIQUE (level_id, alias_normalized)
);

-- Global lookup: one normalized alias → one level (v1)
CREATE UNIQUE INDEX IF NOT EXISTS idx_role_aliases_alias_normalized
  ON role_aliases (alias_normalized);

CREATE INDEX IF NOT EXISTS idx_role_aliases_level_id
  ON role_aliases (level_id);

-- Expected skills per role level (readiness, soft role resolution, gap scoring)
CREATE TABLE IF NOT EXISTS role_level_skills (
  level_id     TEXT NOT NULL REFERENCES role_levels (level_id) ON DELETE CASCADE,
  skill_key    TEXT NOT NULL REFERENCES skills (key) ON DELETE RESTRICT,
  proficiency  TEXT NOT NULL DEFAULT 'intermediate',
  importance   TEXT NOT NULL DEFAULT 'core',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (level_id, skill_key),
  CONSTRAINT role_level_skills_proficiency_check
    CHECK (proficiency IN ('entry', 'intermediate', 'advanced')),
  CONSTRAINT role_level_skills_importance_check
    CHECK (importance IN ('core', 'nice_to_have'))
);

CREATE INDEX IF NOT EXISTS idx_role_level_skills_skill_key
  ON role_level_skills (skill_key);

CREATE TABLE IF NOT EXISTS role_taxonomy_meta (
  id             INTEGER PRIMARY KEY DEFAULT 1,
  version        TEXT NOT NULL DEFAULT '1.0.0',
  source         TEXT,
  last_synced_at TIMESTAMPTZ,
  CONSTRAINT role_taxonomy_meta_singleton CHECK (id = 1)
);

-- =============================================================================
-- 3. CAREER TRAJECTORY CATALOG (incremental ALTER on existing table)
-- =============================================================================
-- Source: infra/sql/002_career_trajectories.sql (+ 004 is_generated, 005 HNSW)
-- `document` JSONB unchanged; add taxonomy FKs for level-aware filter/rank.

ALTER TABLE career_trajectories
  ADD COLUMN IF NOT EXISTS start_level_id TEXT REFERENCES role_levels (level_id),
  ADD COLUMN IF NOT EXISTS target_level_id TEXT REFERENCES role_levels (level_id);

CREATE INDEX IF NOT EXISTS idx_career_trajectories_start_level_id
  ON career_trajectories (start_level_id)
  WHERE start_level_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_career_trajectories_target_level_id
  ON career_trajectories (target_level_id)
  WHERE target_level_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_career_trajectories_level_pair
  ON career_trajectories (start_level_id, target_level_id)
  WHERE start_level_id IS NOT NULL AND target_level_id IS NOT NULL;

-- Optional normalized overlay: catalog skills extracted from document JSON.
-- Populated by backfill job; retrieval can use before full JSON normalization.
CREATE TABLE IF NOT EXISTS career_trajectory_skills (
  id               SERIAL PRIMARY KEY,
  trajectory_id    TEXT NOT NULL REFERENCES career_trajectories (trajectory_id) ON DELETE CASCADE,
  context          TEXT NOT NULL,
  stage_number     INTEGER,
  skill_key        TEXT REFERENCES skills (key) ON DELETE SET NULL,
  raw_skill_label  TEXT NOT NULL,
  proficiency      TEXT,
  importance       TEXT,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT career_trajectory_skills_context_check
    CHECK (context IN ('start_role', 'target_role', 'stage')),
  CONSTRAINT career_trajectory_skills_stage_number_check
    CHECK (
      (context = 'stage' AND stage_number IS NOT NULL)
      OR (context <> 'stage' AND stage_number IS NULL)
    ),
  CONSTRAINT career_trajectory_skills_proficiency_check
    CHECK (proficiency IS NULL OR proficiency IN ('entry', 'intermediate', 'advanced')),
  CONSTRAINT career_trajectory_skills_importance_check
    CHECK (importance IS NULL OR importance IN ('core', 'nice_to_have'))
);

CREATE INDEX IF NOT EXISTS idx_career_trajectory_skills_trajectory
  ON career_trajectory_skills (trajectory_id);

CREATE INDEX IF NOT EXISTS idx_career_trajectory_skills_skill_key
  ON career_trajectory_skills (skill_key)
  WHERE skill_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_career_trajectory_skills_dedup
  ON career_trajectory_skills (
    trajectory_id,
    context,
    COALESCE(stage_number, -1),
    COALESCE(skill_key, raw_skill_label)
  );

-- Editorial queue: free-text catalog skills that could not map to skills.key
CREATE TABLE IF NOT EXISTS skill_label_unmapped (
  id               SERIAL PRIMARY KEY,
  raw_label        TEXT NOT NULL,
  raw_label_norm   TEXT NOT NULL,
  source           TEXT NOT NULL,
  trajectory_id    TEXT REFERENCES career_trajectories (trajectory_id) ON DELETE SET NULL,
  context          TEXT,
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  resolved_skill_key TEXT REFERENCES skills (key) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT skill_label_unmapped_source_check
    CHECK (source IN ('career_trajectory', 'resume', 'manual')),
  CONSTRAINT skill_label_unmapped_raw_norm_unique UNIQUE (raw_label_norm)
);

-- =============================================================================
-- 4. USER TRAJECTORY INSTANCE (incremental ALTER on existing tables)
-- =============================================================================
-- Source: apps/backend/src/db/migrations/0004_free_mephisto.sql
-- profiles.skills stays json array of catalog keys — no schema change required.

ALTER TABLE trajectory_skills
  ADD COLUMN IF NOT EXISTS skill_key TEXT REFERENCES skills (key);

CREATE INDEX IF NOT EXISTS idx_trajectory_skills_skill_key
  ON trajectory_skills (skill_key)
  WHERE skill_key IS NOT NULL;

-- Optional: cache resolved levels at path generation time (nullable until wired)
ALTER TABLE trajectory_path_options
  ADD COLUMN IF NOT EXISTS start_level_id TEXT REFERENCES role_levels (level_id),
  ADD COLUMN IF NOT EXISTS target_level_id TEXT REFERENCES role_levels (level_id);

-- Optional: cache resolved levels on profile after onboarding / trajectory generate
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS resolved_current_level_id TEXT REFERENCES role_levels (level_id),
  ADD COLUMN IF NOT EXISTS resolved_target_level_id TEXT REFERENCES role_levels (level_id);

-- =============================================================================
-- 5. HELPER: normalize alias text (optional; app may duplicate)
-- =============================================================================

CREATE OR REPLACE FUNCTION normalize_role_alias(input TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(trim(regexp_replace(coalesce(input, ''), '\s+', ' ', 'g')));
$$;
