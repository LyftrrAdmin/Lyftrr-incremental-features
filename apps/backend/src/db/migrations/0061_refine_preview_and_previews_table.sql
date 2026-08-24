ALTER TYPE "public"."trajectory_job_kind" ADD VALUE 'refine_preview';--> statement-breakpoint
CREATE TABLE "trajectory_refinement_previews" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"trajectory_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"summary" jsonb NOT NULL,
	"request" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trajectory_refinement_previews" ADD CONSTRAINT "trajectory_refinement_previews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_refinement_previews" ADD CONSTRAINT "trajectory_refinement_previews_trajectory_id_user_trajectories_id_fk" FOREIGN KEY ("trajectory_id") REFERENCES "public"."user_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trajectory_refinement_previews_user_idx" ON "trajectory_refinement_previews" USING btree ("user_id");