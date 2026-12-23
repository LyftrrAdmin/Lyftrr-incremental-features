ALTER TABLE "webinars" ADD COLUMN "video_provider" text DEFAULT 'external' NOT NULL;--> statement-breakpoint
ALTER TABLE "webinars" ADD COLUMN "hms_room_id" text;--> statement-breakpoint
ALTER TABLE "webinars" ADD CONSTRAINT "webinars_video_provider_check" CHECK ("webinars"."video_provider" IN ('external','lyftrr'));