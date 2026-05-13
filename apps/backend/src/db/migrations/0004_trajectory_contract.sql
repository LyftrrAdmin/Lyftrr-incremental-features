CREATE TYPE "public"."effort_level" AS ENUM('low', 'medium', 'high', 'very_high');--> statement-breakpoint
CREATE TYPE "public"."milestone_status" AS ENUM('not_started', 'in_progress', 'done', 'already_known', 'not_relevant');--> statement-breakpoint
CREATE TYPE "public"."skill_status_traj" AS ENUM('pending', 'acquired');--> statement-breakpoint
CREATE TYPE "public"."trajectory_job_kind" AS ENUM('generate_paths', 'generate_milestones', 'refine');--> statement-breakpoint
CREATE TYPE "public"."trajectory_job_status" AS ENUM('queued', 'processing', 'completed', 'failed', 'escalated');--> statement-breakpoint
CREATE TYPE "public"."trajectory_status" AS ENUM('generating', 'ready', 'failed', 'archived');--> statement-breakpoint
CREATE TABLE "lifter_legacy_trajectories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"impact_goal" text DEFAULT '' NOT NULL,
	"document" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "trajectory_status" DEFAULT 'ready' NOT NULL,
	"generated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "riser_trajectories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "trajectory_status" DEFAULT 'generating' NOT NULL,
	"selected_path_option_id" uuid,
	"last_refined_at" timestamp with time zone,
	"is_first_refinement" boolean DEFAULT true NOT NULL,
	"this_week_actions_refresh_on" timestamp with time zone,
	"path_name" text,
	"match_score_pct" integer,
	"roi_indicator" text,
	"salary_lpa" text,
	"timeline_label" text,
	"generated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trajectory_generation_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_job_id" text NOT NULL,
	"generation_id" uuid NOT NULL,
	"riser_trajectory_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "trajectory_job_kind" NOT NULL,
	"status" "trajectory_job_status" DEFAULT 'queued' NOT NULL,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"profile_snapshot" jsonb,
	"correlation_id" text,
	"path_option_id_for_milestones" uuid,
	"started_at" timestamp with time zone,
	"last_event_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trajectory_generation_jobs_public_job_id_unique" UNIQUE("public_job_id")
);
--> statement-breakpoint
CREATE TABLE "trajectory_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stage_id" uuid NOT NULL,
	"sort_order" integer NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"rationale" text DEFAULT '' NOT NULL,
	"recommended_actions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"career_value_inr" bigint DEFAULT 0 NOT NULL,
	"status" "milestone_status" DEFAULT 'not_started' NOT NULL,
	"completion_percent" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trajectory_path_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"riser_trajectory_id" uuid NOT NULL,
	"generation_id" uuid NOT NULL,
	"path_name" text NOT NULL,
	"match_score_pct" integer NOT NULL,
	"is_best_match" boolean DEFAULT false NOT NULL,
	"roi_indicator" text NOT NULL,
	"salary_lpa" text NOT NULL,
	"timeline_label" text NOT NULL,
	"skill_gap_count" integer DEFAULT 0 NOT NULL,
	"effort_level" "effort_level" NOT NULL,
	"why_this_path" text,
	"is_selected" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trajectory_refinement_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"riser_trajectory_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trajectory_skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stage_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" "skill_status_traj" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trajectory_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"riser_trajectory_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"timeline_label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lifter_legacy_trajectories" ADD CONSTRAINT "lifter_legacy_trajectories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "riser_trajectories" ADD CONSTRAINT "riser_trajectories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_generation_jobs" ADD CONSTRAINT "trajectory_generation_jobs_riser_trajectory_id_riser_trajectories_id_fk" FOREIGN KEY ("riser_trajectory_id") REFERENCES "public"."riser_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_generation_jobs" ADD CONSTRAINT "trajectory_generation_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_milestones" ADD CONSTRAINT "trajectory_milestones_stage_id_trajectory_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."trajectory_stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_path_options" ADD CONSTRAINT "trajectory_path_options_riser_trajectory_id_riser_trajectories_id_fk" FOREIGN KEY ("riser_trajectory_id") REFERENCES "public"."riser_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_refinement_log" ADD CONSTRAINT "trajectory_refinement_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_refinement_log" ADD CONSTRAINT "trajectory_refinement_log_riser_trajectory_id_riser_trajectories_id_fk" FOREIGN KEY ("riser_trajectory_id") REFERENCES "public"."riser_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_skills" ADD CONSTRAINT "trajectory_skills_stage_id_trajectory_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."trajectory_stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_stages" ADD CONSTRAINT "trajectory_stages_riser_trajectory_id_riser_trajectories_id_fk" FOREIGN KEY ("riser_trajectory_id") REFERENCES "public"."riser_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lifter_legacy_trajectories_user_unique" ON "lifter_legacy_trajectories" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "riser_trajectories_user_id_unique" ON "riser_trajectories" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "trajectory_generation_jobs_user_idx" ON "trajectory_generation_jobs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "trajectory_generation_jobs_traj_idx" ON "trajectory_generation_jobs" USING btree ("riser_trajectory_id");--> statement-breakpoint
CREATE INDEX "trajectory_milestones_stage_idx" ON "trajectory_milestones" USING btree ("stage_id");--> statement-breakpoint
CREATE INDEX "trajectory_path_options_riser_gen_idx" ON "trajectory_path_options" USING btree ("riser_trajectory_id","generation_id");--> statement-breakpoint
CREATE INDEX "trajectory_refinement_log_user_idx" ON "trajectory_refinement_log" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "trajectory_skills_stage_idx" ON "trajectory_skills" USING btree ("stage_id");--> statement-breakpoint
ALTER TABLE "riser_trajectories" ADD CONSTRAINT "riser_trajectories_selected_path_option_id_trajectory_path_options_id_fk" FOREIGN KEY ("selected_path_option_id") REFERENCES "public"."trajectory_path_options"("id") ON DELETE set null ON UPDATE no action;