ALTER TYPE "public"."audit_action" ADD VALUE 'ACCOUNT_LINKED';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'LINK_ATTEMPTED';--> statement-breakpoint
CREATE TABLE "oauth_providers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" varchar(20) NOT NULL,
	"provider_id" varchar(255) NOT NULL,
	"email" varchar(255),
	"is_primary" boolean DEFAULT false NOT NULL,
	"linked_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "uq_oauth_provider_key" UNIQUE("provider","provider_id")
);
--> statement-breakpoint
CREATE TABLE "plan_selections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"oauth_state" varchar(512) NOT NULL,
	"plan_tier" varchar(20) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	CONSTRAINT "plan_selections_oauth_state_unique" UNIQUE("oauth_state")
);
--> statement-breakpoint
ALTER TABLE "oauth_providers" ADD CONSTRAINT "oauth_providers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_oauth_primary_user" ON "oauth_providers" USING btree ("user_id","is_primary");