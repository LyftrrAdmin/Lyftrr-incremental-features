DROP INDEX "sessions_lifter_slot_active_idx";--> statement-breakpoint
DROP INDEX "sessions_riser_slot_active_idx";--> statement-breakpoint
ALTER TABLE "trajectory_path_options" ADD COLUMN "data_confidence_score" real;--> statement-breakpoint
ALTER TABLE "trajectory_stages" ADD COLUMN "blockers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_lifter_slot_active_idx" ON "sessions" USING btree ("lifter_id","scheduled_at") WHERE "sessions"."status" IN ('ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RISER_CONFIRMATION') AND "sessions"."scheduled_at" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_riser_slot_active_idx" ON "sessions" USING btree ("riser_id","lifter_id","scheduled_at") WHERE "sessions"."status" IN ('PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RISER_CONFIRMATION') AND "sessions"."scheduled_at" IS NOT NULL;