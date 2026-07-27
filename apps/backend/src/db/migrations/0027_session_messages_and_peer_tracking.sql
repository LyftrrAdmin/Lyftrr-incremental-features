-- P3-BE-04.2: session_messages (in-session chat, dual-written from the frontend
-- since 100ms has no chat-message webhook) + per-side join tracking on sessions
-- so peer_joined only flips status to IN_PROGRESS once BOTH parties have
-- joined, not the first. See _command-center plan for full design notes.

ALTER TABLE "sessions"
  ADD COLUMN IF NOT EXISTS "riser_joined_at" timestamp;--> statement-breakpoint

ALTER TABLE "sessions"
  ADD COLUMN IF NOT EXISTS "lifter_joined_at" timestamp;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "session_messages" (
  "id"         uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "session_id" uuid NOT NULL,
  "sender_id"  uuid NOT NULL,
  "content"    text NOT NULL,
  "sent_at"    timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "session_messages"
    ADD CONSTRAINT "session_messages_session_id_sessions_id_fk"
    FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "session_messages"
    ADD CONSTRAINT "session_messages_sender_id_users_id_fk"
    FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "session_messages_session_sent_at_idx" ON "session_messages" USING btree ("session_id","sent_at");
