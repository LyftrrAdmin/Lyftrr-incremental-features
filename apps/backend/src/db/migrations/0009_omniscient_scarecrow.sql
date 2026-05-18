CREATE TYPE "public"."trajectory_job_kind" AS ENUM('generate_paths', 'generate_milestones', 'refine');--> statement-breakpoint
CREATE TYPE "public"."trajectory_job_status" AS ENUM('queued', 'processing', 'completed', 'failed', 'escalated');--> statement-breakpoint
CREATE TABLE "trajectory_generation_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_job_id" text NOT NULL,
	"generation_id" text NOT NULL,
	"trajectory_id" uuid NOT NULL,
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
CREATE TABLE "trajectory_refinement_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"trajectory_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "in_app_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "promo_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"description" text,
	"discount_pct" integer,
	"discount_flat_inr" integer,
	"max_uses" integer,
	"use_count" integer DEFAULT 0 NOT NULL,
	"valid_from" timestamp,
	"valid_until" timestamp,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "promo_codes_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "promo_code" text;--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "discount_applied_inr" integer;--> statement-breakpoint
ALTER TABLE "user_trajectories" ADD COLUMN "trajectory_update_changes" jsonb;--> statement-breakpoint
ALTER TABLE "user_trajectories" ADD COLUMN "sessions_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_trajectories" ADD COLUMN "details_cache" jsonb;--> statement-breakpoint
ALTER TABLE "trajectory_path_options" ADD COLUMN "catalog_trajectory_id" text;--> statement-breakpoint
ALTER TABLE "trajectory_generation_jobs" ADD CONSTRAINT "trajectory_generation_jobs_trajectory_id_user_trajectories_id_fk" FOREIGN KEY ("trajectory_id") REFERENCES "public"."user_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_generation_jobs" ADD CONSTRAINT "trajectory_generation_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_refinement_log" ADD CONSTRAINT "trajectory_refinement_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajectory_refinement_log" ADD CONSTRAINT "trajectory_refinement_log_trajectory_id_user_trajectories_id_fk" FOREIGN KEY ("trajectory_id") REFERENCES "public"."user_trajectories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "in_app_notifications" ADD CONSTRAINT "in_app_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trajectory_generation_jobs_user_idx" ON "trajectory_generation_jobs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "trajectory_generation_jobs_traj_idx" ON "trajectory_generation_jobs" USING btree ("trajectory_id");--> statement-breakpoint
CREATE INDEX "trajectory_refinement_log_user_idx" ON "trajectory_refinement_log" USING btree ("user_id","created_at");