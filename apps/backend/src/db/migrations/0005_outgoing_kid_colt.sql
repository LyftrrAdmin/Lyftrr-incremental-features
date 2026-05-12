ALTER TABLE "profiles" ADD COLUMN "riser_draft" jsonb;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "riser_draft_step" integer;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "lifter_draft" jsonb;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "lifter_draft_step" integer;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "draft_last_updated" timestamp;