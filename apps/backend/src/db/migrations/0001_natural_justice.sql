CREATE TYPE "public"."day_of_week" AS ENUM('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday');--> statement-breakpoint
CREATE TYPE "public"."frequency_preference" AS ENUM('once_a_week', 'twice_a_week', 'once_a_fortnight', 'once_a_month');--> statement-breakpoint
CREATE TYPE "public"."session_style" AS ENUM('structured', 'conversational', 'hands_on');--> statement-breakpoint
CREATE TYPE "public"."delivery_format" AS ENUM('video_call', 'async_feedback', 'chat');--> statement-breakpoint
CREATE TYPE "public"."service_offering_category" AS ENUM('resume_review', 'mock_interview', 'career_guidance', 'skill_coaching', 'networking', 'portfolio_review', 'salary_negotiation', 'other');--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'SIGN_IN';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'SIGN_OUT';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'SIGN_UP';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'TOKEN_REFRESH';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'AUTH_FAILURE';--> statement-breakpoint
CREATE TABLE "availability_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"days_of_week" json DEFAULT '[]'::json NOT NULL,
	"timezone" text NOT NULL,
	"max_sessions_per_week" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"session_style" "session_style" NOT NULL,
	"frequency_preference" "frequency_preference" NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_offerings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lifter_id" uuid NOT NULL,
	"title" text NOT NULL,
	"category" "service_offering_category" NOT NULL,
	"duration_minutes" integer NOT NULL,
	"price_inr" integer NOT NULL,
	"description" text NOT NULL,
	"delivery_format" "delivery_format" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profiles" ALTER COLUMN "industry" SET DATA TYPE varchar(100);--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "target_role" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "target_timeline" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "career_ambition" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "professional_function" varchar(100);--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "resume_parsed" boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "expertise_areas" json DEFAULT '[]'::json;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "key_achievements" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "certifications" json DEFAULT '[]'::json;--> statement-breakpoint
ALTER TABLE "availability_preferences" ADD CONSTRAINT "availability_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_preferences" ADD CONSTRAINT "learning_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_offerings" ADD CONSTRAINT "service_offerings_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "service_offerings_lifter_active_idx" ON "service_offerings" USING btree ("lifter_id","is_active");