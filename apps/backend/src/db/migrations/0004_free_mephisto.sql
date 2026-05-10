CREATE TYPE "public"."effort_level" AS ENUM('low', 'medium', 'high', 'very_high');--> statement-breakpoint
CREATE TYPE "public"."milestone_status" AS ENUM('not_started', 'in_progress', 'done', 'already_known', 'not_relevant');--> statement-breakpoint
CREATE TYPE "public"."skill_status" AS ENUM('pending', 'acquired');--> statement-breakpoint
CREATE TYPE "public"."trajectory_status" AS ENUM('generating', 'ready', 'failed', 'archived');--> statement-breakpoint
CREATE TABLE "career_trajectories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"generation_id" text,
	"status" "trajectory_status" DEFAULT 'generating' NOT NULL,
	"selected_path_id" uuid,
	"path_name" text,
	"match_score_pct" integer,
	"roi_indicator" text,
	"salary_lpa" text,
	"timeline_label" text,
	"refinement_count" integer DEFAULT 0 NOT NULL,
	"last_refined_at" timestamp with time zone,
	"is_first_refinement_used" boolean DEFAULT false NOT NULL,
	"previous_snapshot" jsonb,
	"trajectory_updated" boolean DEFAULT false NOT NULL,
	"this_week_actions" jsonb,
	"this_week_actions_refresh_on" timestamp with time zone,
	"generated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "career_trajectories_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "trajectory_path_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"generation_id" text NOT NULL,
	"path_name" text NOT NULL,
	"match_score_pct" integer NOT NULL,
	"is_best_match" boolean DEFAULT false NOT NULL,
	"roi_indicator" text NOT NULL,
	"salary_lpa" text NOT NULL,
	"timeline_label" text NOT NULL,
	"skill_gap_count" integer NOT NULL,
	"effort_level" "effort_level" NOT NULL,
	"why_this_path" text NOT NULL,
	"is_selected" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trajectory_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trajectory_id" uuid NOT NULL,
	"stage_number" integer NOT NULL,
	"name" text NOT NULL,
	"timeline_label" text NOT NULL,
	"milestone_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trajectory_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stage_id" uuid NOT NULL,
	"trajectory_id" uuid NOT NULL,
	"milestone_order" integer NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"recommended_actions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rationale" text NOT NULL,
	"career_value_inr" integer NOT NULL,
	"status" "milestone_status" DEFAULT 'not_started' NOT NULL,
	"completion_percent" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trajectory_skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stage_id" uuid NOT NULL,
	"trajectory_id" uuid NOT NULL,
	"skill_name" text NOT NULL,
	"status" "skill_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legacy_trajectories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lifter_id" uuid NOT NULL,
	"status" "trajectory_status" DEFAULT 'generating' NOT NULL,
	"impact_goal" text,
	"stages" jsonb,
	"generated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legacy_trajectories_lifter_id_unique" UNIQUE("lifter_id")
);
--> statement-breakpoint
ALTER TABLE "career_trajectories" ADD CONSTRAINT "career_trajectories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_path_options" ADD CONSTRAINT "trajectory_path_options_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_stages" ADD CONSTRAINT "trajectory_stages_trajectory_id_career_trajectories_id_fk" FOREIGN KEY ("trajectory_id") REFERENCES "public"."career_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_milestones" ADD CONSTRAINT "trajectory_milestones_stage_id_trajectory_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."trajectory_stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_milestones" ADD CONSTRAINT "trajectory_milestones_trajectory_id_career_trajectories_id_fk" FOREIGN KEY ("trajectory_id") REFERENCES "public"."career_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_skills" ADD CONSTRAINT "trajectory_skills_stage_id_trajectory_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."trajectory_stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_skills" ADD CONSTRAINT "trajectory_skills_trajectory_id_career_trajectories_id_fk" FOREIGN KEY ("trajectory_id") REFERENCES "public"."career_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legacy_trajectories" ADD CONSTRAINT "legacy_trajectories_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;