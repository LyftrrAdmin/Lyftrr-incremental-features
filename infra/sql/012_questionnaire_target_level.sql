-- Target-role readiness: a third resolved level, read only by the baseline
-- questionnaire. Apply after 011_synthetic_role_levels.sql.
--
-- Why a third column instead of reusing resolved_target_level_id, for whoever
-- reads `profiles` next: the trajectory and the Reality Check score the user's
-- goal against resolved_target_level_id. That column is deliberately left null
-- for an aspirational title -- an unresolved "CTO" must stay unresolved, or the
-- goal is silently scored against a level the user already holds. The
-- questionnaire needs the opposite: it wants a level for that same aspirational
-- title so it can ask what the Riser must be ready for. The two needs conflict,
-- so they get two columns. Nothing outside
-- apps/backend/src/services/baseline-questionnaire.service.ts may read this one,
-- and nothing at all may copy it into resolved_target_level_id; see
-- apps/backend/src/services/__tests__/target-readiness-invariants.test.ts, which
-- fails when that happens.
--
-- ON DELETE SET NULL, not CASCADE: rejecting a bad synthetic level must null the
-- reference and leave the profile alone. Matches the editorial reject path,
-- which nulls every referencing column before deleting the level.

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS questionnaire_target_level_id TEXT;

-- Guarded so re-application on every container start is a no-op.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'role_levels') THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.table_constraints
      WHERE constraint_name = 'profiles_questionnaire_target_level_id_fkey'
    ) THEN
      ALTER TABLE profiles
        ADD CONSTRAINT profiles_questionnaire_target_level_id_fkey
        FOREIGN KEY (questionnaire_target_level_id) REFERENCES role_levels(level_id)
        ON DELETE SET NULL;
    END IF;
  END IF;
END $$;

-- Partial: the column is null for every Riser without a target role, and for
-- every profile resolved before this feature shipped.
CREATE INDEX IF NOT EXISTS idx_profiles_questionnaire_target
  ON profiles (questionnaire_target_level_id)
  WHERE questionnaire_target_level_id IS NOT NULL;

-- Which leg asked for the synthesis. Triage signal for the editorial queue: an
-- aspirational target title is likelier to be vague than a title someone
-- actually holds, so target-origin rows deserve review first.
--
-- Read it as "the leg that synthesized this title FIRST". normalized_title is
-- the primary key of this table and a repeat request for the same title takes
-- the cache-hit path inside write_synthetic_level, so this value is never
-- updated afterwards. A row marked 'current' may well also be somebody's target.
ALTER TABLE role_level_synthesis
  ADD COLUMN IF NOT EXISTS synthesis_origin TEXT NOT NULL DEFAULT 'current';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE table_name = 'role_level_synthesis'
      AND constraint_name = 'role_level_synthesis_synthesis_origin_check'
  ) THEN
    ALTER TABLE role_level_synthesis
      ADD CONSTRAINT role_level_synthesis_synthesis_origin_check
      CHECK (synthesis_origin IN ('current', 'target'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_role_level_synthesis_origin
  ON role_level_synthesis (synthesis_origin, status);
