-- TI-REPUTATION: consolidates TI-SYS-10.1/11.1/12.1, TI-BE-08.1, TI-SYS-13.1.
-- session_reliability_events records system-observed no-shows/late-joins/
-- cancellations (never self-reported disputes — those are unverified claims).
-- reputation_config is a single admin-editable row of scoring weights.
-- profiles gets cached, always-recomputed per-role reputation columns.
-- See _command-center plan for full design notes.

DO $$ BEGIN
  CREATE TYPE "public"."reliability_role" AS ENUM('riser', 'lifter');
-- unique_violation (23505), not just duplicate_object (42710): concurrent
-- CREATE TYPE from two processes racing this migration (e.g. parallel test
-- files each running their own migrate()) can surface as a raw pg_type
-- unique-index collision rather than the friendlier PL/pgSQL exception class.
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."reliability_event_type" AS ENUM('no_show', 'late_join', 'cancellation');
-- unique_violation (23505), not just duplicate_object (42710): concurrent
-- CREATE TYPE from two processes racing this migration (e.g. parallel test
-- files each running their own migrate()) can surface as a raw pg_type
-- unique-index collision rather than the friendlier PL/pgSQL exception class.
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."reputation_status" AS ENUM('insufficient_data', 'scored');
-- unique_violation (23505), not just duplicate_object (42710): concurrent
-- CREATE TYPE from two processes racing this migration (e.g. parallel test
-- files each running their own migrate()) can surface as a raw pg_type
-- unique-index collision rather than the friendlier PL/pgSQL exception class.
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "session_reliability_events" (
  "id"         uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "session_id" uuid NOT NULL,
  "user_id"    uuid NOT NULL,
  "role"       "reliability_role" NOT NULL,
  "event_type" "reliability_event_type" NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "session_reliability_events"
    ADD CONSTRAINT "session_reliability_events_session_id_sessions_id_fk"
    FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE restrict ON UPDATE no action;
-- unique_violation (23505), not just duplicate_object (42710): concurrent
-- CREATE TYPE from two processes racing this migration (e.g. parallel test
-- files each running their own migrate()) can surface as a raw pg_type
-- unique-index collision rather than the friendlier PL/pgSQL exception class.
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "session_reliability_events"
    ADD CONSTRAINT "session_reliability_events_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
-- unique_violation (23505), not just duplicate_object (42710): concurrent
-- CREATE TYPE from two processes racing this migration (e.g. parallel test
-- files each running their own migrate()) can surface as a raw pg_type
-- unique-index collision rather than the friendlier PL/pgSQL exception class.
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "session_reliability_events_user_role_idx" ON "session_reliability_events" USING btree ("user_id","role");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "reputation_config" (
  "id"                     uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "no_show_penalty"        integer DEFAULT 25 NOT NULL,
  "late_join_penalty"      integer DEFAULT 10 NOT NULL,
  "cancellation_penalty"   integer DEFAULT 15 NOT NULL,
  "reliability_weight_pct" integer DEFAULT 60 NOT NULL,
  "min_sessions_for_score" integer DEFAULT 3 NOT NULL,
  "updated_at"             timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

-- Seed the one singleton row, idempotently — the app always operates on
-- whichever single row already exists, never inserts a second.
INSERT INTO "reputation_config" ("id")
SELECT gen_random_uuid()
WHERE NOT EXISTS (SELECT 1 FROM "reputation_config");--> statement-breakpoint

ALTER TABLE "profiles"
  ADD COLUMN IF NOT EXISTS "lifter_reputation_score" integer;--> statement-breakpoint

ALTER TABLE "profiles"
  ADD COLUMN IF NOT EXISTS "lifter_reputation_status" "reputation_status" DEFAULT 'insufficient_data' NOT NULL;--> statement-breakpoint

ALTER TABLE "profiles"
  ADD COLUMN IF NOT EXISTS "riser_reputation_score" integer;--> statement-breakpoint

ALTER TABLE "profiles"
  ADD COLUMN IF NOT EXISTS "riser_reputation_status" "reputation_status" DEFAULT 'insufficient_data' NOT NULL;
