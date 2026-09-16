-- Structure for milestone action rows: the indented read-only detail lines a
-- row covers, and the one-line payoff the Riser walks away with.
--
-- Additive only. Existing rows get '[]' and NULL, there is no backfill, and
-- both columns take a default or are nullable so Postgres performs no table
-- rewrite. Detail lines are NOT rows: they never enter
-- milestoneCompletionFromActivities, which is why splitting actions into more
-- rows - not nesting checkboxes - is what restores progress granularity.
-- IF NOT EXISTS because this migration was renumbered 0074 -> 0075 by the
-- develop merge AFTER its SQL had already been applied to dev databases under
-- the old number. Re-running must be a no-op there; a fresh database gets the
-- columns either way.
ALTER TABLE "trajectory_activities" ADD COLUMN IF NOT EXISTS "details" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "trajectory_activities" ADD COLUMN IF NOT EXISTS "gain" text;
