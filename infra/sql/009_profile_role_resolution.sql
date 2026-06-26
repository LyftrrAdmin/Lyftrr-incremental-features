-- Profile role resolution persistence, lifter_skills, user_skills, editorial queue.
-- Apply after 006_role_taxonomy.sql and 008_role_level_skills.sql.
-- role_levels FK columns are TEXT without FK when role_levels is absent (dev/test).

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS resolved_current_level_id TEXT,
  ADD COLUMN IF NOT EXISTS resolved_target_level_id TEXT,
  ADD COLUMN IF NOT EXISTS role_resolution_meta JSONB;

ALTER TABLE trajectory_path_options
  ADD COLUMN IF NOT EXISTS start_level_id TEXT,
  ADD COLUMN IF NOT EXISTS target_level_id TEXT;

CREATE TABLE IF NOT EXISTS lifter_skills (
  lifter_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_key   TEXT NOT NULL REFERENCES skills(key),
  proficiency TEXT NOT NULL DEFAULT 'intermediate',
  PRIMARY KEY (lifter_id, skill_key)
);

CREATE INDEX IF NOT EXISTS idx_lifter_skills_skill ON lifter_skills(skill_key);

CREATE TABLE IF NOT EXISTS user_skills (
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_key    TEXT NOT NULL REFERENCES skills(key),
  proficiency  SMALLINT NOT NULL DEFAULT 0 CHECK (proficiency BETWEEN 0 AND 3),
  source       TEXT NOT NULL DEFAULT 'onboarding',
  assessed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, skill_key)
);

CREATE INDEX IF NOT EXISTS idx_user_skills_skill ON user_skills(skill_key);

CREATE TABLE IF NOT EXISTS taxonomy_editorial_queue (
  id            SERIAL PRIMARY KEY,
  status        TEXT NOT NULL DEFAULT 'pending',
  proposal      JSONB NOT NULL,
  proposed_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  review_notes  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_taxonomy_editorial_queue_status
  ON taxonomy_editorial_queue(status);

-- Optional overlay tables (from 008_taxonomy design); idempotent.
CREATE TABLE IF NOT EXISTS career_trajectory_skills (
  id              SERIAL PRIMARY KEY,
  trajectory_id   TEXT NOT NULL REFERENCES career_trajectories(trajectory_id) ON DELETE CASCADE,
  context         TEXT NOT NULL CHECK (context IN ('start_role', 'target_role', 'stage')),
  stage_number    INTEGER,
  skill_key       TEXT REFERENCES skills(key),
  raw_skill_label TEXT NOT NULL,
  proficiency     TEXT,
  importance      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_career_trajectory_skills_trajectory
  ON career_trajectory_skills(trajectory_id);

CREATE TABLE IF NOT EXISTS skill_label_unmapped (
  id                 SERIAL PRIMARY KEY,
  raw_label          TEXT NOT NULL,
  raw_label_norm     TEXT NOT NULL,
  source             TEXT NOT NULL,
  trajectory_id      TEXT REFERENCES career_trajectories(trajectory_id) ON DELETE SET NULL,
  context            TEXT,
  occurrence_count   INTEGER NOT NULL DEFAULT 1,
  resolved_skill_key TEXT REFERENCES skills(key) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT skill_label_unmapped_source_check
    CHECK (source IN ('career_trajectory', 'resume', 'manual')),
  CONSTRAINT skill_label_unmapped_raw_norm_unique UNIQUE (raw_label_norm)
);

-- Add FK to role_levels when taxonomy table exists (safe no-op wrapper).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'role_levels') THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.table_constraints
      WHERE constraint_name = 'profiles_resolved_current_level_id_fkey'
    ) THEN
      ALTER TABLE profiles
        ADD CONSTRAINT profiles_resolved_current_level_id_fkey
        FOREIGN KEY (resolved_current_level_id) REFERENCES role_levels(level_id);
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.table_constraints
      WHERE constraint_name = 'profiles_resolved_target_level_id_fkey'
    ) THEN
      ALTER TABLE profiles
        ADD CONSTRAINT profiles_resolved_target_level_id_fkey
        FOREIGN KEY (resolved_target_level_id) REFERENCES role_levels(level_id);
    END IF;
  END IF;
END $$;
