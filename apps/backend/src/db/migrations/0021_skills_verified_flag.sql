-- Skills catalog trust flag. Seeded/curated skills are verified; skills created
-- from user free text during onboarding are verified=false until an admin promotes
-- them. Search/recommendations and the validation resolver load ONLY verified
-- skills (see loadCatalogFromDb) — unverified keys are still valid on profiles.
ALTER TABLE "skills" ADD COLUMN IF NOT EXISTS "verified" boolean NOT NULL DEFAULT true;
