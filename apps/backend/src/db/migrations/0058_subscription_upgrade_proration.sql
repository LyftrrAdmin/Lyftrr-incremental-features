-- Postgres refuses to use a brand-new enum value in the same transaction that
-- adds it, so these ADD VALUE statements only add the values here; application
-- code that writes 'SUBSCRIPTION_UPGRADED' / 'superseded' runs in a later,
-- separate transaction (normal request handling), which is fine.
ALTER TYPE "public"."audit_action" ADD VALUE 'SUBSCRIPTION_UPGRADED';--> statement-breakpoint
ALTER TYPE "public"."subscription_status" ADD VALUE 'superseded';--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "proration_credit_inr" integer;--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "supersedes_record_id" uuid;--> statement-breakpoint
ALTER TABLE "subscription_records" ADD CONSTRAINT "subscription_records_supersedes_record_id_subscription_records_id_fk" FOREIGN KEY ("supersedes_record_id") REFERENCES "public"."subscription_records"("id") ON DELETE no action ON UPDATE no action;
