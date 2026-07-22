-- Denormalized, trigger-maintained matching index. See db/schema/lifter-match-index.ts
-- for the rationale. Triggers that keep this table in sync are NOT created here — they
-- live in db/index.ts's ensureLifterMatchIndexTriggers(), applied idempotently at
-- bootstrap, mirroring this codebase's existing audit-log trigger precedent (raw SQL,
-- not tracked in drizzle's migration journal).

CREATE TABLE IF NOT EXISTS "lifter_match_index" (
  "lifter_id" uuid PRIMARY KEY NOT NULL,
  "skill_keys" text[] DEFAULT '{}' NOT NULL,
  "track_id" text,
  "ordinal" integer,
  "is_bookable" boolean DEFAULT false NOT NULL,
  "reputation_score" integer,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lifter_match_index_skill_keys_gin_idx" ON "lifter_match_index" USING GIN ("skill_keys");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "lifter_match_index" ADD CONSTRAINT "lifter_match_index_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object OR unique_violation THEN null;
END $$;
