-- Manual, Lifter-authored session recap shown to the Riser on the Session
-- Completed screen — the product's chosen substitute for an AI-generated
-- summary (P3-AI-01.1), not a stopgap for it.

ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "lifter_summary" text;
