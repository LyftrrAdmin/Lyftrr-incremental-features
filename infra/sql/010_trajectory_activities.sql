-- Per-user trackable activities (Gap 4b readiness update loop).
-- Copy-on-select from catalog taggedActivities when milestones are persisted.
-- Apply after 009_profile_role_resolution.sql (skills + user_skills) and
-- trajectory_milestones / user_trajectories (backend 0004).

DO $$ BEGIN
  CREATE TYPE activity_status AS ENUM ('not_started', 'in_progress', 'done');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS trajectory_activities (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  milestone_id        UUID NOT NULL REFERENCES trajectory_milestones(id) ON DELETE CASCADE,
  trajectory_id       UUID NOT NULL REFERENCES user_trajectories(id) ON DELETE CASCADE,
  skill_key           TEXT NOT NULL REFERENCES skills(key),
  action              TEXT NOT NULL,
  activity_order      INTEGER NOT NULL DEFAULT 1,
  proficiency_target  SMALLINT NOT NULL DEFAULT 2
                        CHECK (proficiency_target BETWEEN 1 AND 3),
  status              activity_status NOT NULL DEFAULT 'not_started',
  source              TEXT NOT NULL DEFAULT 'catalog',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trajectory_activities_milestone
  ON trajectory_activities(milestone_id);

CREATE INDEX IF NOT EXISTS idx_trajectory_activities_trajectory
  ON trajectory_activities(trajectory_id);

CREATE INDEX IF NOT EXISTS idx_trajectory_activities_skill
  ON trajectory_activities(skill_key);
