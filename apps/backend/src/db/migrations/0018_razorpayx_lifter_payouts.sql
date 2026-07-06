-- RazorPayX lifter payouts: new enums, tables, and profiles column
-- Bank/UPI details are NOT stored here — they live in RazorPayX (PCI DSS compliant).
-- We store only the RazorPayX contact/payout IDs as opaque references.

DO $$ BEGIN
  CREATE TYPE "public"."session_payment_status" AS ENUM(
    'created', 'paid', 'in_escrow', 'released', 'disputed', 'refunded'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."lifter_payout_status" AS ENUM(
    'queued', 'processing', 'processed', 'failed', 'reversed'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."session_dispute_status" AS ENUM(
    'open', 'under_review', 'resolved_release', 'resolved_refund'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

-- New audit_action values
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'SESSION_ORDER_CREATED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'SESSION_PAYMENT_CAPTURED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'ESCROW_STARTED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'ESCROW_RELEASED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'PAYOUT_QUEUED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'PAYOUT_PROCESSED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'PAYOUT_FAILED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'PAYOUT_REVERSED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'DISPUTE_RAISED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'DISPUTE_RESOLVED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'FUND_ACCOUNT_REGISTERED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "session_payments" (
  "id"                   uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "session_id"           uuid NOT NULL,
  "riser_id"             uuid NOT NULL,
  "lifter_id"            uuid NOT NULL,
  "razorpay_order_id"    text,
  "razorpay_payment_id"  text,
  "amount_paise"         integer NOT NULL,
  "platform_fee_paise"   integer NOT NULL,
  "lifter_payout_paise"  integer NOT NULL,
  "status"               "session_payment_status" DEFAULT 'created' NOT NULL,
  "escrow_release_at"    timestamp with time zone,
  "bullmq_job_id"        text,
  "created_at"           timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"           timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "session_payments_session_id_unique" UNIQUE("session_id"),
  CONSTRAINT "session_payments_razorpay_order_id_unique" UNIQUE("razorpay_order_id"),
  CONSTRAINT "session_payments_razorpay_payment_id_unique" UNIQUE("razorpay_payment_id")
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "lifter_payouts" (
  "id"                          uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id"                     uuid NOT NULL,
  "session_payment_id"          uuid NOT NULL,
  "razorpayx_fund_account_id"   text NOT NULL,
  "razorpayx_payout_id"         text,
  "amount_paise"                integer NOT NULL,
  "mode"                        text NOT NULL,
  "status"                      "lifter_payout_status" DEFAULT 'queued' NOT NULL,
  "utr"                         text,
  "failure_reason"              text,
  "created_at"                  timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"                  timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "lifter_payouts_session_payment_id_unique" UNIQUE("session_payment_id"),
  CONSTRAINT "lifter_payouts_razorpayx_payout_id_unique" UNIQUE("razorpayx_payout_id")
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "session_disputes" (
  "id"                   uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "session_payment_id"   uuid NOT NULL,
  "raised_by"            uuid NOT NULL,
  "reason"               text NOT NULL,
  "description"          text,
  "status"               "session_dispute_status" DEFAULT 'open' NOT NULL,
  "admin_notes"          text,
  "resolved_by"          uuid,
  "resolved_at"          timestamp with time zone,
  "created_at"           timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"           timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "session_disputes_session_payment_id_unique" UNIQUE("session_payment_id")
);--> statement-breakpoint

-- profiles: add RazorPayX contact reference (opaque ID only — no financial data)
ALTER TABLE "profiles"
  ADD COLUMN IF NOT EXISTS "razorpayx_contact_id" text;--> statement-breakpoint

-- Foreign keys
DO $$ BEGIN
  ALTER TABLE "session_payments"
    ADD CONSTRAINT "session_payments_session_id_sessions_id_fk"
    FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "session_payments"
    ADD CONSTRAINT "session_payments_riser_id_users_id_fk"
    FOREIGN KEY ("riser_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "session_payments"
    ADD CONSTRAINT "session_payments_lifter_id_users_id_fk"
    FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "lifter_payouts"
    ADD CONSTRAINT "lifter_payouts_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "lifter_payouts"
    ADD CONSTRAINT "lifter_payouts_session_payment_id_session_payments_id_fk"
    FOREIGN KEY ("session_payment_id") REFERENCES "public"."session_payments"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "session_disputes"
    ADD CONSTRAINT "session_disputes_session_payment_id_session_payments_id_fk"
    FOREIGN KEY ("session_payment_id") REFERENCES "public"."session_payments"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "session_disputes"
    ADD CONSTRAINT "session_disputes_raised_by_users_id_fk"
    FOREIGN KEY ("raised_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "session_disputes"
    ADD CONSTRAINT "session_disputes_resolved_by_users_id_fk"
    FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
