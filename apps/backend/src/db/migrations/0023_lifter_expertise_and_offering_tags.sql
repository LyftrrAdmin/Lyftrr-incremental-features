-- Lifter "Define expertise" step gains two fields: who they mentor (multi-select,
-- distinct from the closed skills catalog behind expertise_areas) and how long
-- they've been mentoring (distinct from years_experience, which is career length).
-- Also adds an optional per-offering "what you will be helping with" tag list.
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "who_do_you_help" json DEFAULT '[]'::json;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "mentoring_years_experience" varchar(20);--> statement-breakpoint
ALTER TABLE "service_offerings" ADD COLUMN IF NOT EXISTS "helping_with_tags" json DEFAULT '[]'::json;
