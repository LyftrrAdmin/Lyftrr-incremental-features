DROP INDEX "sessions_lifter_slot_active_idx";--> statement-breakpoint
DROP INDEX "sessions_riser_slot_active_idx";--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "response_deadline" timestamp;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "proposed_alternative_at" timestamp;--> statement-breakpoint
-- PENDING_RISER_CONFIRMATION is deliberately left out of both predicates below.
-- Postgres forbids using a newly-added enum value in the same transaction that
-- added it (0040 adds it above), and drizzle-orm's migrate() runs every pending
-- migration in one transaction — so referencing it here breaks a fresh/catch-up
-- deploy. A follow-up migration adds it back to both indexes once 0040 has
-- committed on every environment.
CREATE UNIQUE INDEX "sessions_lifter_slot_active_idx" ON "sessions" USING btree ("lifter_id","scheduled_at") WHERE "sessions"."status" IN ('ACCEPTED', 'SCHEDULED', 'IN_PROGRESS') AND "sessions"."scheduled_at" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_riser_slot_active_idx" ON "sessions" USING btree ("riser_id","lifter_id","scheduled_at") WHERE "sessions"."status" IN ('PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS') AND "sessions"."scheduled_at" IS NOT NULL;
