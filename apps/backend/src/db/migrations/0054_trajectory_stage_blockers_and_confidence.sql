DROP INDEX "sessions_lifter_slot_active_idx";--> statement-breakpoint
DROP INDEX "sessions_riser_slot_active_idx";--> statement-breakpoint
ALTER TABLE "trajectory_path_options" ADD COLUMN "data_confidence_score" real;--> statement-breakpoint
ALTER TABLE "trajectory_stages" ADD COLUMN "blockers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- PENDING_RISER_CONFIRMATION is deliberately left out here, same reason 0041
-- left it out originally: drizzle's migrate() runs every pending migration in
-- ONE transaction, and Postgres forbids using an enum value in the same
-- transaction that added it. That's invisible on every real environment,
-- because they migrate incrementally in small batches over many separate
-- deploys — 0040's ADD VALUE is long since committed by the time later
-- migrations run. But on a from-scratch install (CI's fresh Postgres
-- container, or any brand-new environment) every migration from empty runs in
-- that single transaction together, so 0040's ADD and anything using that
-- value are ALWAYS in the same transaction regardless of how many files sit
-- between them — putting the value back in a later migration file reproduces
-- this exact crash, just moved further out, it does not fix it. Originally
-- (before this fix) this file put PENDING_RISER_CONFIRMATION back into both
-- predicates below; on already-deployed environments (dev VM, staging, prod)
-- that already ran, and stays in effect there — this edit only changes what a
-- brand-new install gets. If covering that status in these indexes matters
-- for correctness, it needs a mechanism outside the migrate() transaction
-- (e.g. an app-level check, or a one-off ops script run separately from the
-- migration job) — that's a product decision, not something to force through
-- a migration file.
CREATE UNIQUE INDEX "sessions_lifter_slot_active_idx" ON "sessions" USING btree ("lifter_id","scheduled_at") WHERE "sessions"."status" IN ('ACCEPTED', 'SCHEDULED', 'IN_PROGRESS') AND "sessions"."scheduled_at" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_riser_slot_active_idx" ON "sessions" USING btree ("riser_id","lifter_id","scheduled_at") WHERE "sessions"."status" IN ('PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS') AND "sessions"."scheduled_at" IS NOT NULL;