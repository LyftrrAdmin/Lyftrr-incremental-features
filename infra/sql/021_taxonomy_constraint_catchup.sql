-- Restore the constraints Drizzle's 0076 dropped.
--
-- role_tracks, role_levels and role_level_synthesis are created by BOTH
-- infra/sql (006, 011) and apps/backend/src/db/migrations/0076_baseline_
-- questionnaire_role_taxonomy_catchup.sql. Both use CREATE TABLE IF NOT EXISTS,
-- so whichever migrator runs first defines the shape -- and Drizzle's version
-- carries only the primary key, dropping two foreign keys, one unique
-- constraint and one check.
--
-- WHICH ENVIRONMENTS ARE AFFECTED -- the two halves differ, and the second is
-- not safe to assume:
--
--   role_tracks / role_levels   created by 006, authored 2026-06-05 -- three
--     months before 0076 existed. Any environment migrated in that window has
--     the correct shape and 0076 was a no-op for it.
--
--   role_level_synthesis        created by 011, authored 2026-09-08 -- only
--     SEVEN DAYS before 0076. Every deploy runs lyftrr-migrate (Drizzle)
--     BEFORE lyftrr-ai-migrate, so this table has the correct shape only if a
--     deploy landed inside that seven-day window. Otherwise 0076 created it
--     weak first and 011 became a no-op.
--
-- This is not hypothetical: the local development database was found in exactly
-- that split state -- role_tracks and role_levels correct, role_level_synthesis
-- missing all three of its constraints. So this migration may well be repairing
-- production rather than only provisioning fresh environments. Check before
-- assuming it is a no-op there:
--
--   SELECT conname FROM pg_constraint
--    WHERE conrelid = 'role_level_synthesis'::regclass AND contype IN ('f','c');
--
-- Every statement below is guarded on the constraint not already existing, so
-- this is a no-op on a correctly-shaped database and safe to re-run.
--
-- Apply after 020_role_resolution_adjudication.sql.

-- role_levels.track_id -> role_tracks(track_id)
DO $$
BEGIN
  IF to_regclass('role_levels') IS NOT NULL
     AND to_regclass('role_tracks') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_levels_track_id_fkey'
     ) THEN
    -- A row whose track is absent would make the FK fail. Nothing should create
    -- one, but an environment that seeded levels before tracks can hold them,
    -- and the migrate job aborting mid-run leaves a half-applied schema.
    DELETE FROM role_levels l
     WHERE NOT EXISTS (SELECT 1 FROM role_tracks t WHERE t.track_id = l.track_id);

    ALTER TABLE role_levels
      ADD CONSTRAINT role_levels_track_id_fkey
      FOREIGN KEY (track_id) REFERENCES role_tracks(track_id) ON DELETE CASCADE;
  END IF;
END $$;

-- UNIQUE (track_id, ordinal) on role_levels.
--
-- ordinal is a per-track ALLOCATION key, not a seniority: the synthesis writer
-- assigns it in insertion order within a track. Uniqueness per track is what
-- makes it an allocation key at all.
--
-- Duplicates are swept first. Adding a UNIQUE constraint over existing rows
-- raises 23505, and with ON_ERROR_STOP=1 plus set -e in docker-entrypoint.sh
-- that aborts the migrate job and leaves the AI schema half-applied. Migration
-- 015 hit exactly this.
DO $$
BEGIN
  IF to_regclass('role_levels') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_levels_track_id_ordinal_key'
     ) THEN
    DELETE FROM role_levels a
     USING role_levels b
     WHERE a.level_id > b.level_id
       AND a.track_id = b.track_id
       AND a.ordinal = b.ordinal;

    ALTER TABLE role_levels
      ADD CONSTRAINT role_levels_track_id_ordinal_key UNIQUE (track_id, ordinal);
  END IF;
END $$;

-- role_level_synthesis.level_id -> role_levels(level_id)
DO $$
BEGIN
  IF to_regclass('role_level_synthesis') IS NOT NULL
     AND to_regclass('role_levels') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_level_synthesis_level_id_fkey'
     ) THEN
    DELETE FROM role_level_synthesis s
     WHERE NOT EXISTS (SELECT 1 FROM role_levels l WHERE l.level_id = s.level_id);

    ALTER TABLE role_level_synthesis
      ADD CONSTRAINT role_level_synthesis_level_id_fkey
      FOREIGN KEY (level_id) REFERENCES role_levels(level_id) ON DELETE CASCADE;
  END IF;
END $$;

-- role_level_synthesis.synthesized_by -> users(id)
--
-- users is created by Drizzle and always exists by the time this runs, but the
-- guard costs nothing and keeps this file runnable against a partially built
-- database.
DO $$
BEGIN
  IF to_regclass('role_level_synthesis') IS NOT NULL
     AND to_regclass('users') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_level_synthesis_synthesized_by_fkey'
     ) THEN
    UPDATE role_level_synthesis s
       SET synthesized_by = NULL
     WHERE s.synthesized_by IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s.synthesized_by);

    ALTER TABLE role_level_synthesis
      ADD CONSTRAINT role_level_synthesis_synthesized_by_fkey
      FOREIGN KEY (synthesized_by) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;

-- role_level_synthesis.status CHECK
DO $$
BEGIN
  IF to_regclass('role_level_synthesis') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_level_synthesis_status_check'
     ) THEN
    UPDATE role_level_synthesis
       SET status = 'active'
     WHERE status NOT IN ('active', 'promoted', 'rejected');

    ALTER TABLE role_level_synthesis
      ADD CONSTRAINT role_level_synthesis_status_check
      CHECK (status IN ('active', 'promoted', 'rejected'));
  END IF;
END $$;
