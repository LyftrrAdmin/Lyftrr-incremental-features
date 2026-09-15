ALTER TYPE "public"."audit_action" ADD VALUE 'SESSION_PAYMENT_FAILED' BEFORE 'ESCROW_STARTED';--> statement-breakpoint
ALTER TYPE "public"."session_payment_status" ADD VALUE 'failed';