CREATE TABLE "lifter_fund_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lifter_id" uuid NOT NULL,
	"razorpayx_fund_account_id" text NOT NULL,
	"bank_name" text,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lifter_fund_accounts_razorpayx_fa_uq" UNIQUE("razorpayx_fund_account_id")
);
--> statement-breakpoint
ALTER TABLE "lifter_fund_accounts" ADD CONSTRAINT "lifter_fund_accounts_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;