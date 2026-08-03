-- AI-estimated BARS proficiency (1-3) per resume-derived skill, keyed by
-- skillKey. Pending until confirmed via the baseline questionnaire — never
-- written to user_skills directly, only offered as a pre-selected suggestion.

ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "resume_skill_estimates" jsonb;
