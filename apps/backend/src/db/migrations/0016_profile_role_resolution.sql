-- Profile role resolution persistence + lifter/user skills + editorial queue

ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "resolved_current_level_id" text;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "resolved_target_level_id" text;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "role_resolution_meta" jsonb;
--> statement-breakpoint
ALTER TABLE "trajectory_path_options" ADD COLUMN IF NOT EXISTS "start_level_id" text;
--> statement-breakpoint
ALTER TABLE "trajectory_path_options" ADD COLUMN IF NOT EXISTS "target_level_id" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lifter_skills" (
  "lifter_id" uuid NOT NULL,
  "skill_key" text NOT NULL,
  "proficiency" text DEFAULT 'intermediate' NOT NULL,
  CONSTRAINT "lifter_skills_lifter_id_skill_key_pk" PRIMARY KEY("lifter_id","skill_key")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lifter_skills_skill" ON "lifter_skills" ("skill_key");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "lifter_skills" ADD CONSTRAINT "lifter_skills_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "lifter_skills" ADD CONSTRAINT "lifter_skills_skill_key_skills_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skills"("key") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_skills" (
  "user_id" uuid NOT NULL,
  "skill_key" text NOT NULL,
  "proficiency" smallint DEFAULT 0 NOT NULL,
  "source" text DEFAULT 'onboarding' NOT NULL,
  "assessed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "user_skills_user_id_skill_key_pk" PRIMARY KEY("user_id","skill_key")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_user_skills_skill" ON "user_skills" ("skill_key");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user_skills" ADD CONSTRAINT "user_skills_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user_skills" ADD CONSTRAINT "user_skills_skill_key_skills_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skills"("key") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "taxonomy_editorial_queue" (
  "id" serial PRIMARY KEY NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "proposal" jsonb NOT NULL,
  "proposed_by" uuid,
  "reviewed_by" uuid,
  "review_notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "reviewed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_taxonomy_editorial_queue_status" ON "taxonomy_editorial_queue" ("status");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "taxonomy_editorial_queue" ADD CONSTRAINT "taxonomy_editorial_queue_proposed_by_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "taxonomy_editorial_queue" ADD CONSTRAINT "taxonomy_editorial_queue_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
