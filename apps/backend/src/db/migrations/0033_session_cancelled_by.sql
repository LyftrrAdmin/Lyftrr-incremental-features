-- Tracks who cancelled a session — the raw actor id, not a role label, so
-- "was it the lifter" is always derived by comparing to sessions.lifter_id
-- rather than a separately-stored fact that could drift from it. Lets the
-- Riser-facing UI distinguish "the Lifter declined me" (show recovery
-- options) from "I cancelled" (no recovery prompt needed) — previously only
-- visible, if at all, in an admin-only audit-log row.

ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "cancelled_by" uuid REFERENCES "users"("id") ON DELETE SET NULL;
