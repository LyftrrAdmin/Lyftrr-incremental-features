-- Catch-up migration for schema already committed and already applied to some
-- environments via `drizzle-kit push` (baseline-questionnaire / role-taxonomy
-- work — see apps/backend/src/db/schema/role-taxonomy.ts, profiles.ts,
-- trajectory-activities.ts) but never formally migrated. IF NOT EXISTS /
-- conditional guards make this safe to run regardless of which environments
-- already have it. Not authored by, or reviewed with, whoever owns that
-- feature — flag to them before merging if anything here looks wrong.
CREATE TABLE IF NOT EXISTS "role_level_synthesis" (
	"normalized_title" text PRIMARY KEY NOT NULL,
	"level_id" text NOT NULL,
	"raw_title" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"raw_response" jsonb,
	"status" text DEFAULT 'active' NOT NULL,
	"synthesized_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_levels" (
	"level_id" text PRIMARY KEY NOT NULL,
	"track_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"canonical_title" text NOT NULL,
	"is_synthetic" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_tracks" (
	"track_id" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"industry" text,
	"function" text,
	"is_synthetic" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "questionnaire_target_level_id" text;--> statement-breakpoint
ALTER TABLE "trajectory_activities" ADD COLUMN IF NOT EXISTS "details" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "trajectory_activities" ADD COLUMN IF NOT EXISTS "gain" text;