ALTER TYPE "public"."audit_action" ADD VALUE 'PAYOUT_MARKED_MANUAL';--> statement-breakpoint
ALTER TYPE "public"."lifter_payout_status" ADD VALUE 'manual';--> statement-breakpoint
ALTER TABLE "lifter_payouts" ALTER COLUMN "razorpayx_fund_account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_records" ADD COLUMN "billing_state" text;--> statement-breakpoint
ALTER TABLE "lifter_fund_accounts" ADD COLUMN "is_verified" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "session_payments" ADD COLUMN "platform_fee_gst_paise" integer;