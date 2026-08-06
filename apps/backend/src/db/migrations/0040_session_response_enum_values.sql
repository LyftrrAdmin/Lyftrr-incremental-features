-- Split out from the session-response-flow migration: Postgres refuses to use a
-- brand-new enum value in the same transaction that adds it ("unsafe use of new
-- value... New enum values must be committed before they can be used"). This
-- migration only adds the values; 0041 (a separate transaction) uses them.
ALTER TYPE "public"."session_status" ADD VALUE 'PENDING_RISER_CONFIRMATION';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'SESSION_RESCHEDULE_PROPOSED';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'SESSION_RESCHEDULE_CONFIRMED';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'SESSION_RESCHEDULE_REJECTED';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'SESSION_EXPIRED';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'SESSION_PAYMENT_REFUNDED';
