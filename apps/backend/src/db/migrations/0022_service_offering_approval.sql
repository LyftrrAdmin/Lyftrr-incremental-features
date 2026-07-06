-- Admin approval gate for Lifter service offerings. `is_active` is Lifter-controlled and only
-- toggles whether an already-approved offering is currently bookable — it never granted Riser
-- visibility on its own, so anything a Lifter created was instantly visible with no review.
-- New/edited offerings now default to 'pending' and stay invisible to Risers (see
-- connect-lifters.service.ts / sessions.service.ts) until an admin approves them.
CREATE TYPE "public"."offering_approval_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
ALTER TABLE "service_offerings" ADD COLUMN IF NOT EXISTS "approval_status" "public"."offering_approval_status" NOT NULL DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "service_offerings" ADD COLUMN IF NOT EXISTS "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "service_offerings" ADD COLUMN IF NOT EXISTS "reviewed_at" timestamp;--> statement-breakpoint
ALTER TABLE "service_offerings" ADD COLUMN IF NOT EXISTS "rejection_reason" text;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_offerings"
    ADD CONSTRAINT "service_offerings_reviewed_by_users_id_fk"
    FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_offerings_approval_status_idx" ON "service_offerings" USING btree ("approval_status");
--> statement-breakpoint
-- One-time backfill: offerings that were already active before this migration were created
-- under the old no-review flow — treat them as already approved rather than retroactively
-- hiding sessions Risers may already be relying on.
UPDATE "service_offerings" SET "approval_status" = 'approved' WHERE "is_active" = true;
