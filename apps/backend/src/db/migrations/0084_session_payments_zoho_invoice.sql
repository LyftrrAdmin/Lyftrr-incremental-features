ALTER TABLE "session_payments" ADD COLUMN "zoho_invoice_id" text;--> statement-breakpoint
ALTER TABLE "session_payments" ADD COLUMN "zoho_invoice_number" text;--> statement-breakpoint
ALTER TABLE "session_payments" ADD COLUMN "zoho_invoicing_at" timestamp with time zone;