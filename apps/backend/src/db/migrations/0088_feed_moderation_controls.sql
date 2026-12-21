CREATE TABLE "feed_blocked_domains" (
	"domain" text PRIMARY KEY NOT NULL,
	"reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feed_user_restrictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"reason" text NOT NULL,
	"expires_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lifted_at" timestamp with time zone,
	"lifted_by" uuid,
	CONSTRAINT "feed_user_restrictions_kind_check" CHECK ("feed_user_restrictions"."kind" IN ('muted','no_links'))
);
--> statement-breakpoint
ALTER TABLE "feed_blocked_domains" ADD CONSTRAINT "feed_blocked_domains_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_user_restrictions" ADD CONSTRAINT "feed_user_restrictions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_user_restrictions" ADD CONSTRAINT "feed_user_restrictions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_user_restrictions" ADD CONSTRAINT "feed_user_restrictions_lifted_by_users_id_fk" FOREIGN KEY ("lifted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feed_user_restrictions_user_idx" ON "feed_user_restrictions" USING btree ("user_id","lifted_at");--> statement-breakpoint
CREATE INDEX "feed_user_restrictions_created_idx" ON "feed_user_restrictions" USING btree ("created_at" DESC NULLS LAST);