CREATE TYPE "public"."plan_billing_period" AS ENUM('monthly', 'yearly', 'free');--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "billing_period" "plan_billing_period" DEFAULT 'free' NOT NULL;--> statement-breakpoint
-- One-time backfill from the slug convention existing rows already follow
-- ('*-monthly' / '*-yearly') — after this, billing_period is the column of
-- record and slug is never parsed for this purpose again.
UPDATE "plans" SET "billing_period" = 'yearly' WHERE "slug" LIKE '%-yearly';--> statement-breakpoint
UPDATE "plans" SET "billing_period" = 'monthly' WHERE "slug" LIKE '%-monthly';