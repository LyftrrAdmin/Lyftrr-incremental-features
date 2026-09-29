ALTER TABLE "subscription_records" ADD COLUMN "zoho_invoice_id" text;--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "zoho_invoice_number" text;--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "zoho_invoicing_at" timestamp;