-- Expected skills per role level for skill-based role resolution (S1).
-- Apply after 006_role_taxonomy.sql.

CREATE TABLE IF NOT EXISTS role_level_skills (
  level_id        TEXT NOT NULL REFERENCES role_levels(level_id) ON DELETE CASCADE,
  skill_key       TEXT NOT NULL,
  importance      TEXT NOT NULL DEFAULT 'core'
    CHECK (importance IN ('core', 'nice_to_have')),
  min_proficiency SMALLINT NOT NULL DEFAULT 1
    CHECK (min_proficiency BETWEEN 0 AND 3),
  source          TEXT NOT NULL DEFAULT 'seed',
  PRIMARY KEY (level_id, skill_key)
);

CREATE INDEX IF NOT EXISTS idx_role_level_skills_level
  ON role_level_skills (level_id);

CREATE INDEX IF NOT EXISTS idx_role_level_skills_skill
  ON role_level_skills (skill_key);
