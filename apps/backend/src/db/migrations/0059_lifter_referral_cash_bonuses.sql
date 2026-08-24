CREATE TYPE "public"."referral_cash_bonus_type" AS ENUM('signup', 'conversion');--> statement-breakpoint
CREATE TABLE "referral_cash_bonuses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"referral_id" uuid NOT NULL,
	"referrer_id" uuid NOT NULL,
	"bonus_type" "referral_cash_bonus_type" NOT NULL,
	"amount_inr" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "referral_cash_bonuses" ADD CONSTRAINT "referral_cash_bonuses_referral_id_referrals_id_fk" FOREIGN KEY ("referral_id") REFERENCES "public"."referrals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_cash_bonuses" ADD CONSTRAINT "referral_cash_bonuses_referrer_id_users_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "referral_cash_bonuses_referral_type_unique" ON "referral_cash_bonuses" USING btree ("referral_id","bonus_type");--> statement-breakpoint
CREATE INDEX "referral_cash_bonuses_referrer_idx" ON "referral_cash_bonuses" USING btree ("referrer_id");