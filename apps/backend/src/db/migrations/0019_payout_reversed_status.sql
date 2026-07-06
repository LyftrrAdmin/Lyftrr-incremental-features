-- Add 'payout_reversed' to session_payment_status.
-- Set when a completed payout later bounces (RazorPayX payout.reversed): the money
-- is owed again and awaits re-release once the lifter registers a valid fund account.
DO $$ BEGIN
  ALTER TYPE "public"."session_payment_status" ADD VALUE IF NOT EXISTS 'payout_reversed';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
