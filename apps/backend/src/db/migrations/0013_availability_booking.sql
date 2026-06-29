-- P4-BE-04 (Lifter Availability) + P3-BE-02 (Session Booking) foundation.
-- Expand + backfill only: availability_preferences is left in place and dropped
-- in a later migration once onboarding/admin/reset readers move to the new tables.

-- ── user_settings: absorb timezone + weekly cap from availability_preferences ──
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "timezone" text DEFAULT 'Asia/Kolkata' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "max_sessions_per_week" integer DEFAULT 2 NOT NULL;--> statement-breakpoint

-- Backfill: upsert each lifter's timezone + cap. INSERT supplies the default
-- notification_prefs for users without a settings row yet; ON CONFLICT updates
-- timezone/cap on existing rows without disturbing their notification_prefs.
INSERT INTO "user_settings" ("user_id", "notification_prefs", "timezone", "max_sessions_per_week")
SELECT
  ap."user_id",
  '{"sessionReminders":{"push":true,"inApp":true},"trajectoryUpdates":{"push":true,"inApp":true},"communityActivity":{"push":false,"inApp":true},"systemAlerts":{"push":true,"inApp":true}}'::jsonb,
  ap."timezone",
  ap."max_sessions_per_week"
FROM "availability_preferences" ap
ON CONFLICT ("user_id") DO UPDATE SET
  "timezone" = EXCLUDED."timezone",
  "max_sessions_per_week" = EXCLUDED."max_sessions_per_week";--> statement-breakpoint

-- ── availability_windows: recurring weekly bookable times ─────────────────────
CREATE TABLE IF NOT EXISTS "availability_windows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lifter_id" uuid NOT NULL,
	"day_of_week" "day_of_week" NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "availability_windows" ADD CONSTRAINT "availability_windows_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "availability_windows_lifter_idx" ON "availability_windows" USING btree ("lifter_id");--> statement-breakpoint

-- ── availability_exceptions: one-off blackout / extra dates ───────────────────
DO $$ BEGIN
  CREATE TYPE "public"."availability_exception_type" AS ENUM('blackout', 'extra');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "availability_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lifter_id" uuid NOT NULL,
	"date" date NOT NULL,
	"type" "availability_exception_type" DEFAULT 'blackout' NOT NULL,
	"start_time" time,
	"end_time" time,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "availability_exceptions" ADD CONSTRAINT "availability_exceptions_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "availability_exceptions_lifter_date_idx" ON "availability_exceptions" USING btree ("lifter_id","date");--> statement-breakpoint

-- NOTE: availability_windows is intentionally left EMPTY by this migration.
-- Recurring bookable hours are not guessed from onboarding days — each Lifter
-- sets their own real hours via the availability API + time-picker UI. Existing
-- onboarded Lifters simply have no open slots until they do so.

-- ── sessions: link the booking + guard against double-booking ─────────────────
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "offering_id" uuid;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "topic_notes" text;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sessions" ADD CONSTRAINT "sessions_offering_id_service_offerings_id_fk" FOREIGN KEY ("offering_id") REFERENCES "public"."service_offerings"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sessions_lifter_slot_active_idx" ON "sessions" USING btree ("lifter_id","scheduled_at") WHERE "status" IN ('ACCEPTED', 'SCHEDULED', 'IN_PROGRESS') AND "scheduled_at" IS NOT NULL;
