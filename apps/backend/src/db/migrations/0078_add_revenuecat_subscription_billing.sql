CREATE TYPE "public"."subscription_environment" AS ENUM('production', 'sandbox');--> statement-breakpoint
CREATE TYPE "public"."subscription_provider" AS ENUM('razorpay', 'revenuecat');--> statement-breakpoint
CREATE TYPE "public"."subscription_store" AS ENUM('app_store', 'play_store');--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "revenuecat_entitlement_id" text;--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "provider" "subscription_provider" DEFAULT 'razorpay' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "revenuecat_subscription_id" text;--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "store" "subscription_store";--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "environment" "subscription_environment";--> statement-breakpoint
ALTER TABLE "subscription_records" ADD CONSTRAINT "subscription_records_revenuecat_subscription_id_unique" UNIQUE("revenuecat_subscription_id");