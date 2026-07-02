-- P3-BE-06: Session Feedback & Review API.
-- Post-session feedback both parties leave. Riser-authored rows are public
-- (Lifter profile reviews); Lifter-authored rows are private/write-only.

DO $$ BEGIN
  CREATE TYPE "public"."feedback_author_role" AS ENUM('riser', 'lifter');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE 'FEEDBACK_SUBMITTED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "session_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"author_role" "feedback_author_role" NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"outcome_tags" json DEFAULT '[]'::json NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "session_feedback" ADD CONSTRAINT "session_feedback_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "session_feedback" ADD CONSTRAINT "session_feedback_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "session_feedback" ADD CONSTRAINT "session_feedback_subject_id_users_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "session_feedback_session_author_idx" ON "session_feedback" USING btree ("session_id","author_role");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "session_feedback_subject_role_idx" ON "session_feedback" USING btree ("subject_id","author_role");
