ALTER TABLE "trajectory_milestones" ADD COLUMN IF NOT EXISTS "evidence_link" text;
--> statement-breakpoint
ALTER TABLE "trajectory_milestones" ADD COLUMN IF NOT EXISTS "evidence_note" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "trajectory_milestone_skill_ratings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "milestone_id" uuid NOT NULL,
  "skill_name" text NOT NULL,
  "rating" smallint NOT NULL,
  "rated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "trajectory_milestone_skill_ratings_unique_idx" ON "trajectory_milestone_skill_ratings" USING btree ("milestone_id","skill_name");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "trajectory_milestone_skill_ratings" ADD CONSTRAINT "tmsr_milestone_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."trajectory_milestones"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
