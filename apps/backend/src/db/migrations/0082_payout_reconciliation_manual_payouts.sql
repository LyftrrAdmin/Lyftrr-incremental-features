ALTER TYPE "public"."audit_action" ADD VALUE 'PAYOUT_MARKED_MANUAL';--> statement-breakpoint
ALTER TYPE "public"."lifter_payout_status" ADD VALUE 'manual';--> statement-breakpoint
ALTER TABLE "lifter_payouts" ALTER COLUMN "razorpayx_fund_account_id" DROP NOT NULL;