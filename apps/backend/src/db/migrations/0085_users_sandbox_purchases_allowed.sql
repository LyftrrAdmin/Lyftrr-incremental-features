ALTER TYPE "public"."audit_action" ADD VALUE 'USER_SANDBOX_PURCHASES_ALLOWED' BEFORE 'VERIFICATION_SUBMITTED';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'USER_SANDBOX_PURCHASES_REVOKED' BEFORE 'VERIFICATION_SUBMITTED';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "sandbox_purchases_allowed" boolean DEFAULT false NOT NULL;