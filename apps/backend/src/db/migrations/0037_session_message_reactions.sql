-- Real, persisted per-message reactions for the Live Session chat — one row
-- per (message, user, emoji), so a reaction survives a reload unlike a
-- broadcast-only signal (e.g. Raise Hand).

CREATE TABLE IF NOT EXISTS "session_message_reactions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "message_id" uuid NOT NULL REFERENCES "session_messages"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "emoji" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "session_message_reactions_unique_idx"
  ON "session_message_reactions" ("message_id", "user_id", "emoji");
