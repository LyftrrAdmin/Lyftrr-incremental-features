CREATE TABLE "pulse_insights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"insight_type" varchar(40) NOT NULL,
	"triggering_event_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"rationale" text,
	"cta_url" text,
	"cta_label" text,
	"day_key" varchar(10) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pulse_insights_user_day_uq" UNIQUE("user_id","day_key")
);
--> statement-breakpoint
ALTER TABLE "pulse_insights" ADD CONSTRAINT "pulse_insights_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_pulse_insights_user_created" ON "pulse_insights" USING btree ("user_id","created_at");