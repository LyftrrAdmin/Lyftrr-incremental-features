-- Support ticket system (DRIFT-018): riser/lifter self-service ticket raising,
-- admin resolution. Attachments (if any) are stored in a private GCS bucket and
-- referenced here only by an opaque object key — never a public URL.

DO $$ BEGIN
  CREATE TYPE "public"."support_ticket_status" AS ENUM(
    'open', 'in_progress', 'resolved'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'SUPPORT_TICKET_RAISED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'SUPPORT_TICKET_STATUS_CHANGED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'SUPPORT_TICKET_RESOLVED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "support_tickets" (
  "id"              uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "raised_by"       uuid NOT NULL,
  "title"           text NOT NULL,
  "description"     text NOT NULL,
  "attachment_key"  text,
  "status"          "support_ticket_status" DEFAULT 'open' NOT NULL,
  "admin_notes"     text,
  "resolved_by"     uuid,
  "resolved_at"     timestamp with time zone,
  "created_at"      timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"      timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "support_tickets"
    ADD CONSTRAINT "support_tickets_raised_by_users_id_fk"
    FOREIGN KEY ("raised_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "support_tickets"
    ADD CONSTRAINT "support_tickets_resolved_by_users_id_fk"
    FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "support_tickets_raised_by_status_created_idx" ON "support_tickets" USING btree ("raised_by","status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_tickets_status_idx" ON "support_tickets" USING btree ("status");
