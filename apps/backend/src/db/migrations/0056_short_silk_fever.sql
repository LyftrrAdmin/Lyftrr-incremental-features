CREATE TYPE "public"."movement_type" AS ENUM('grow_in_track', 'switch_careers', 'exploring');--> statement-breakpoint
CREATE TYPE "public"."salary_dip_comfort" AS ENUM('not_at_all', 'short_term', 'comfortable');--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "movement_type" "movement_type";--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "salary_dip_comfort" "salary_dip_comfort";