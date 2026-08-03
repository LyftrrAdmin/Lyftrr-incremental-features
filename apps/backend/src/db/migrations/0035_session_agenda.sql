-- Ordered, Lifter-authored agenda for a specific session (array of
-- {label, duration_minutes}). Replaces the previously hardcoded, fake
-- AGENDA_ITEMS constant on the Live Session screen.

ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "agenda" jsonb;
