CREATE TABLE "badges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"badge_type" varchar(30) NOT NULL,
	"awarded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"triggered_by" varchar(100),
	CONSTRAINT "badges_user_type_uq" UNIQUE("user_id","badge_type")
);
--> statement-breakpoint
CREATE TABLE "gamification_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entity_id" varchar(100) NOT NULL,
	"event_type" varchar(30) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gamification_events_user_entity_type_uq" UNIQUE("user_id","entity_id","event_type")
);
--> statement-breakpoint
ALTER TABLE "badges" ADD CONSTRAINT "badges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gamification_events" ADD CONSTRAINT "gamification_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_badges_user" ON "badges" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_gamification_events_user" ON "gamification_events" USING btree ("user_id","created_at");
