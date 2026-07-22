-- P3-BE-06: session_feedback gets a mentee_prepared boolean (lifter-authored rows
-- only) and a result_tags array (riser-authored, career-outcome tags — distinct
-- from the existing outcome_tags, which is actually about coaching manner).
-- profiles gets a denormalized rating_avg/rating_count, recomputed on every new
-- riser review by feedback.service.ts's submitFeedback(). See _command-center
-- plan for full design notes.

ALTER TABLE "session_feedback"
  ADD COLUMN IF NOT EXISTS "result_tags" json DEFAULT '[]'::json NOT NULL;--> statement-breakpoint

ALTER TABLE "session_feedback"
  ADD COLUMN IF NOT EXISTS "mentee_prepared" boolean;--> statement-breakpoint

ALTER TABLE "profiles"
  ADD COLUMN IF NOT EXISTS "rating_avg" numeric(2, 1);--> statement-breakpoint

ALTER TABLE "profiles"
  ADD COLUMN IF NOT EXISTS "rating_count" integer DEFAULT 0 NOT NULL;
