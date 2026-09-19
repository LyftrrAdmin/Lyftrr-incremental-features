-- Rescue of schema objects orphaned by the `008_` filename prefix collision.
--
-- WHY THIS FILE EXISTS
-- --------------------
-- `apps/AI/docker-entrypoint.sh` now DISCOVERS `infra/sql/*.sql` in `sort -V` order
-- and applies everything except an explicit skip list. It used to apply a hardcoded
-- list, and that is how the collision below went unnoticed. Two files share the
-- `008_` prefix:
--
--   infra/sql/008_role_level_skills.sql                    <- applied
--   infra/sql/008_taxonomy_and_trajectory_skill_links.sql  <- on the skip list, never applied
--
-- The shared prefix makes the second look covered at a glance. It is not, and it
-- must NOT simply be dropped from the skip list: most of its content duplicates migrations
-- that do run (006 creates the role taxonomy tables, 008_role_level_skills creates
-- `skills` / `role_level_skills` with a DIFFERENT and authoritative shape, 009 adds
-- the profile columns and the overlay tables), and it additionally issues ALTER
-- statements against `trajectory_skills`, `trajectory_path_options` and `profiles`
-- — all Node/Drizzle-owned tables. Running those from the AI entrypoint would cross
-- an ownership boundary and fight the Drizzle migrator.
--
-- So: DO NOT remove `008_taxonomy_and_trajectory_skill_links.sql` from the
-- entrypoint's SKIP_MIGRATIONS list. It stays on disk as the design reference
-- only. This file carries forward
-- the objects that exist ONLY there, transcribed from it verbatim:
--
--   1. idx_career_trajectories_level_pair   (composite start/target level index)
--   2. career_trajectory_skills             (overlay table — full 008 shape)
--   3. skill_label_unmapped                 (editorial bucket for unmapped labels)
--   4. normalize_role_alias()               (SQL-side alias normalisation)
--
-- Note on 2 and 3: `009_profile_role_resolution.sql` (which DOES run) creates a
-- reduced version of both tables — it omits `career_trajectory_skills.sort_order`,
-- the dedup unique index that `apps/AI/scripts/backfill_trajectory_skill_links.py`
-- relies on for its `ON CONFLICT DO NOTHING`, the skill_key partial index, and two
-- CHECK constraints. The CREATE TABLE statements below are therefore no-ops on an
-- already-migrated database, and the ALTER/CREATE INDEX statements that follow them
-- bring the reduced version up to the 008 shape. Everything here is idempotent and
-- safe to re-run.
--
-- FK targets used below — `career_trajectories` (002) and `skills`
-- (008_role_level_skills / backend 0008_skills_catalog) — are both in the applied
-- set, so this migration has no dependency on the unapplied 008 file.

-- =============================================================================
-- 1. Composite level-pair index on the trajectory catalog
--    (the level-indexed retrieval leg filters on both columns together)
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_career_trajectories_level_pair
  ON career_trajectories (start_level_id, target_level_id)
  WHERE start_level_id IS NOT NULL AND target_level_id IS NOT NULL;

-- =============================================================================
-- 2. career_trajectory_skills — normalized overlay of catalog skills
-- =============================================================================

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

-- Bring a 009-created (reduced) table up to the 008 shape.
ALTER TABLE career_trajectory_skills
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'career_trajectory_skills_stage_number_check'
  ) THEN
    ALTER TABLE career_trajectory_skills
      ADD CONSTRAINT career_trajectory_skills_stage_number_check
      CHECK (
        (context = 'stage' AND stage_number IS NOT NULL)
        OR (context <> 'stage' AND stage_number IS NULL)
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'career_trajectory_skills_proficiency_check'
  ) THEN
    ALTER TABLE career_trajectory_skills
      ADD CONSTRAINT career_trajectory_skills_proficiency_check
      CHECK (proficiency IS NULL OR proficiency IN ('entry', 'intermediate', 'advanced'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'career_trajectory_skills_importance_check'
  ) THEN
    ALTER TABLE career_trajectory_skills
      ADD CONSTRAINT career_trajectory_skills_importance_check
      CHECK (importance IS NULL OR importance IN ('core', 'nice_to_have'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_career_trajectory_skills_trajectory
  ON career_trajectory_skills (trajectory_id);

CREATE INDEX IF NOT EXISTS idx_career_trajectory_skills_skill_key
  ON career_trajectory_skills (skill_key)
  WHERE skill_key IS NOT NULL;

-- Collapse pre-existing duplicates BEFORE the unique index is created.
--
-- The chicken-and-egg is real: `scripts/backfill_trajectory_skill_links.py` inserts
-- with a bare `ON CONFLICT DO NOTHING`, which dedupes nothing until the index below
-- exists — so any database that ran the backfill before this migration may already
-- hold duplicate rows. `CREATE UNIQUE INDEX` over duplicates raises 23505, and with
-- `ON_ERROR_STOP=1` plus `set -e` in docker-entrypoint.sh that aborts the whole
-- migrate job with 013/014 applied and 015–020 not: a half-applied schema. Deleting
-- the duplicates (keeping the lowest `id`, i.e. the first row written) makes this
-- migration self-healing instead. The DO block guards the case where the table does
-- not exist yet — the CREATE TABLE above always makes it, but keeping the guard means
-- this block is safe to lift or re-run in isolation.
DO $$
BEGIN
  IF to_regclass('public.career_trajectory_skills') IS NOT NULL THEN
    DELETE FROM career_trajectory_skills a USING career_trajectory_skills b
     WHERE a.id > b.id AND a.trajectory_id = b.trajectory_id AND a.context = b.context
       AND COALESCE(a.stage_number, -1) = COALESCE(b.stage_number, -1)
       AND COALESCE(a.skill_key, a.raw_skill_label) = COALESCE(b.skill_key, b.raw_skill_label);
  END IF;
END $$;

-- Required by scripts/backfill_trajectory_skill_links.py: its INSERT uses a bare
-- `ON CONFLICT DO NOTHING`, which dedupes nothing without this index.
CREATE UNIQUE INDEX IF NOT EXISTS idx_career_trajectory_skills_dedup
  ON career_trajectory_skills (
    trajectory_id,
    context,
    COALESCE(stage_number, -1),
    COALESCE(skill_key, raw_skill_label)
  );

-- =============================================================================
-- 3. skill_label_unmapped — editorial queue for labels that did not map
-- =============================================================================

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
-- 4. normalize_role_alias() — SQL-side alias normalisation
-- =============================================================================

CREATE OR REPLACE FUNCTION normalize_role_alias(input TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(trim(regexp_replace(coalesce(input, ''), '\s+', ' ', 'g')));
$$;
