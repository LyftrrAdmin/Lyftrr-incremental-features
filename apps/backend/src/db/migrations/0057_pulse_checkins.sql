CREATE TABLE "pulse_checkins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"energy" varchar(40) NOT NULL,
	"life_change" text,
	"blockers" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pulse_checkins" ADD CONSTRAINT "pulse_checkins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_pulse_checkins_user_created" ON "pulse_checkins" USING btree ("user_id","created_at");
