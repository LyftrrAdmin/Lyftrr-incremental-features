-- Referral programme backend: unique per-user referral codes, funnel tracking
-- (link_clicked -> signup -> first_session), admin-configurable reward tiers,
-- and a reward grant ledger. See _command-center plan for full design notes.

DO $$ BEGIN
  CREATE TYPE "public"."referral_status" AS ENUM(
    'pending', 'converted'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."referral_reward_type" AS ENUM(
    'free_month', 'discount_pct', 'discount_flat_inr'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."referral_no_subscription_behavior" AS ENUM(
    'grant_free_month_of_plan', 'bank_credit', 'exclude'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."referral_reward_status" AS ENUM(
    'pending_credit', 'applied', 'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'REFERRAL_SIGNUP_ATTRIBUTED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'REFERRAL_SELF_BLOCKED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'REFERRAL_CAP_EXCEEDED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'REFERRAL_CONVERTED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'REFERRAL_REWARD_GRANTED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TYPE "public"."audit_action" ADD VALUE IF NOT EXISTS 'REFERRAL_REWARD_APPLIED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "referral_code" text;--> statement-breakpoint
-- A UNIQUE constraint's implicit index collision raises duplicate_table
-- (42P07), not duplicate_object (42710) — catch both for true idempotency.
DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "users_referral_code_unique" UNIQUE("referral_code");
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "referral_link_clicks" (
  "id"         uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "code"       text NOT NULL,
  "clicked_at" timestamp with time zone DEFAULT now() NOT NULL,
  "ip_hash"    text
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "referrals" (
  "id"               uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "referrer_id"      uuid NOT NULL,
  "referred_user_id" uuid NOT NULL,
  "code_used"        text NOT NULL,
  "status"           "referral_status" DEFAULT 'pending' NOT NULL,
  "signed_up_at"     timestamp with time zone DEFAULT now() NOT NULL,
  "converted_at"     timestamp with time zone,
  "created_at"       timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"       timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "referrals_referred_user_id_unique" UNIQUE("referred_user_id")
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "referral_reward_tiers" (
  "id"                       uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversions_required"     integer NOT NULL,
  "reward_type"              "referral_reward_type" NOT NULL,
  "reward_value"             integer,
  "reward_plan_slug"         text,
  "no_subscription_behavior" "referral_no_subscription_behavior" NOT NULL,
  "is_active"                boolean DEFAULT true NOT NULL,
  "created_at"               timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"               timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "referral_reward_tiers_conversions_required_unique" UNIQUE("conversions_required")
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "referral_rewards" (
  "id"                             uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "referrer_id"                    uuid NOT NULL,
  "tier_id"                        uuid NOT NULL,
  "status"                         "referral_reward_status" DEFAULT 'pending_credit' NOT NULL,
  "applied_subscription_record_id" uuid,
  "subscription_activation_job_id" text,
  "granted_at"                     timestamp with time zone DEFAULT now() NOT NULL,
  "applied_at"                     timestamp with time zone,
  "created_at"                     timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"                     timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "referrals"
    ADD CONSTRAINT "referrals_referrer_id_users_id_fk"
    FOREIGN KEY ("referrer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "referrals"
    ADD CONSTRAINT "referrals_referred_user_id_users_id_fk"
    FOREIGN KEY ("referred_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "referral_reward_tiers"
    ADD CONSTRAINT "referral_reward_tiers_reward_plan_slug_plans_slug_fk"
    FOREIGN KEY ("reward_plan_slug") REFERENCES "public"."plans"("slug") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "referral_rewards"
    ADD CONSTRAINT "referral_rewards_referrer_id_users_id_fk"
    FOREIGN KEY ("referrer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "referral_rewards"
    ADD CONSTRAINT "referral_rewards_tier_id_referral_reward_tiers_id_fk"
    FOREIGN KEY ("tier_id") REFERENCES "public"."referral_reward_tiers"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "referral_rewards"
    ADD CONSTRAINT "referral_rewards_applied_subscription_record_id_subscription_records_id_fk"
    FOREIGN KEY ("applied_subscription_record_id") REFERENCES "public"."subscription_records"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "referrals_referrer_status_idx" ON "referrals" USING btree ("referrer_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referral_rewards_referrer_tier_idx" ON "referral_rewards" USING btree ("referrer_id","tier_id");
