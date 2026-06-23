-- Extend the verification_status_state enum with two intermediate states:
--   under_review      → admin has opened the application and is actively reviewing
--   changes_requested → admin sent it back to the Lifter with written feedback
DO $$ BEGIN
  ALTER TYPE "public"."verification_status_state" ADD VALUE 'under_review';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."verification_status_state" ADD VALUE 'changes_requested';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

-- Extend the audit_action enum with matching audit trail entries
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE 'VERIFICATION_UNDER_REVIEW';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE 'VERIFICATION_CHANGES_REQUESTED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

-- Add feedback column: required for request_changes / reject, null otherwise
ALTER TABLE "verification_status" ADD COLUMN IF NOT EXISTS "feedback" text;
--> statement-breakpoint

-- Add reviewed_by: the admin who last acted on this application (nullable —
-- unset until first admin action, set null if that admin is deleted)
ALTER TABLE "verification_status" ADD COLUMN IF NOT EXISTS "reviewed_by" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "verification_status"
    ADD CONSTRAINT "verification_status_reviewed_by_users_id_fk"
    FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
