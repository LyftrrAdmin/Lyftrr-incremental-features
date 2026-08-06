CREATE TABLE "skill_search_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "skill_key" text NOT NULL,
  "searched_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "skill_search_events" ADD CONSTRAINT "skill_search_events_skill_key_skills_key_fk"
  FOREIGN KEY ("skill_key") REFERENCES "public"."skills"("key") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "skill_search_events_skill_key_searched_at_idx" ON "skill_search_events" ("skill_key", "searched_at");
