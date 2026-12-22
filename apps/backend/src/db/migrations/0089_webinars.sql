CREATE TABLE "webinar_registrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"webinar_id" uuid NOT NULL,
	"user_id" uuid,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'registered' NOT NULL,
	"join_token" text NOT NULL,
	"source" text,
	"reminder_24h_sent_at" timestamp with time zone,
	"reminder_1h_sent_at" timestamp with time zone,
	"attended_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webinar_registrations_join_token_unique" UNIQUE("join_token"),
	CONSTRAINT "webinar_registrations_status_check" CHECK ("webinar_registrations"."status" IN ('registered','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "webinar_tags" (
	"webinar_id" uuid NOT NULL,
	"tag" text NOT NULL,
	"skill_key" text,
	CONSTRAINT "webinar_tags_webinar_id_tag_pk" PRIMARY KEY("webinar_id","tag")
);
--> statement-breakpoint
CREATE TABLE "webinars" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"title" text NOT NULL,
	"slug" text,
	"description" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"duration_minutes" smallint NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"price_paise" integer DEFAULT 0 NOT NULL,
	"capacity" integer,
	"join_url" text,
	"recording_url" text,
	"allow_external" boolean DEFAULT true NOT NULL,
	"registered_count" integer DEFAULT 0 NOT NULL,
	"attended_count" integer DEFAULT 0 NOT NULL,
	"hidden_at" timestamp with time zone,
	"cancelled_reason" text,
	"followup_sent_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webinars_slug_unique" UNIQUE("slug"),
	CONSTRAINT "webinars_status_check" CHECK ("webinars"."status" IN ('draft','published','cancelled')),
	CONSTRAINT "webinars_duration_check" CHECK ("webinars"."duration_minutes" BETWEEN 15 AND 480),
	CONSTRAINT "webinars_price_check" CHECK ("webinars"."price_paise" >= 0),
	CONSTRAINT "webinars_capacity_check" CHECK ("webinars"."capacity" IS NULL OR "webinars"."capacity" > 0)
);
--> statement-breakpoint
ALTER TABLE "webinar_registrations" ADD CONSTRAINT "webinar_registrations_webinar_id_webinars_id_fk" FOREIGN KEY ("webinar_id") REFERENCES "public"."webinars"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webinar_registrations" ADD CONSTRAINT "webinar_registrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webinar_tags" ADD CONSTRAINT "webinar_tags_webinar_id_webinars_id_fk" FOREIGN KEY ("webinar_id") REFERENCES "public"."webinars"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webinars" ADD CONSTRAINT "webinars_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "webinar_registrations_webinar_email_uniq" ON "webinar_registrations" USING btree ("webinar_id","email");--> statement-breakpoint
CREATE INDEX "webinar_registrations_user_idx" ON "webinar_registrations" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "webinar_registrations_webinar_status_idx" ON "webinar_registrations" USING btree ("webinar_id","status");--> statement-breakpoint
CREATE INDEX "webinar_tags_skill_idx" ON "webinar_tags" USING btree ("skill_key");--> statement-breakpoint
CREATE INDEX "webinars_status_starts_idx" ON "webinars" USING btree ("status","starts_at");--> statement-breakpoint
CREATE INDEX "webinars_host_idx" ON "webinars" USING btree ("host_id","starts_at" DESC NULLS LAST);