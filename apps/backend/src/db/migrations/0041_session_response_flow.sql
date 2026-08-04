DROP INDEX "sessions_lifter_slot_active_idx";--> statement-breakpoint
DROP INDEX "sessions_riser_slot_active_idx";--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "response_deadline" timestamp;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "proposed_alternative_at" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_lifter_slot_active_idx" ON "sessions" USING btree ("lifter_id","scheduled_at") WHERE "sessions"."status" IN ('ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RISER_CONFIRMATION') AND "sessions"."scheduled_at" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_riser_slot_active_idx" ON "sessions" USING btree ("riser_id","lifter_id","scheduled_at") WHERE "sessions"."status" IN ('PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RISER_CONFIRMATION') AND "sessions"."scheduled_at" IS NOT NULL;
