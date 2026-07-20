DO $$ BEGIN
  CREATE TYPE "public"."activity_status" AS ENUM('not_started', 'in_progress', 'done');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "trajectory_activities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "milestone_id" uuid NOT NULL,
  "trajectory_id" uuid NOT NULL,
  "skill_key" text NOT NULL,
  "action" text NOT NULL,
  "activity_order" integer DEFAULT 1 NOT NULL,
  "proficiency_target" smallint DEFAULT 2 NOT NULL,
  "status" "activity_status" DEFAULT 'not_started' NOT NULL,
  "source" text DEFAULT 'catalog' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_trajectory_activities_milestone" ON "trajectory_activities" USING btree ("milestone_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_trajectory_activities_trajectory" ON "trajectory_activities" USING btree ("trajectory_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_trajectory_activities_skill" ON "trajectory_activities" USING btree ("skill_key");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "trajectory_activities" ADD CONSTRAINT "trajectory_activities_milestone_id_trajectory_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."trajectory_milestones"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "trajectory_activities" ADD CONSTRAINT "trajectory_activities_trajectory_id_user_trajectories_id_fk" FOREIGN KEY ("trajectory_id") REFERENCES "public"."user_trajectories"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "trajectory_activities" ADD CONSTRAINT "trajectory_activities_skill_key_skills_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skills"("key") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
