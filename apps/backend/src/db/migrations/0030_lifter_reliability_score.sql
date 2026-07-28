-- Adds a reliability-only sub-score alongside the existing blended reputation
-- score, so matching (lifter-match.utils.ts) can weight reliability
-- independently of feedback rating instead of re-decomposing an already-
-- blended number. See reputation.service.ts's refreshReputationScore().

ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "lifter_reliability_score" integer;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "riser_reliability_score" integer;
--> statement-breakpoint
ALTER TABLE "lifter_match_index" ADD COLUMN IF NOT EXISTS "rating_score" integer;
--> statement-breakpoint
ALTER TABLE "lifter_match_index" ADD COLUMN IF NOT EXISTS "reliability_score" integer;
