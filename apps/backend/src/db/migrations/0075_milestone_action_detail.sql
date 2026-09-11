-- Structure for milestone action rows: the indented read-only detail lines a
-- row covers, and the one-line payoff the Riser walks away with.
--
-- Additive only. Existing rows get '[]' and NULL, there is no backfill, and
-- both columns take a default or are nullable so Postgres performs no table
-- rewrite. Detail lines are NOT rows: they never enter
-- milestoneCompletionFromActivities, which is why splitting actions into more
-- rows - not nesting checkboxes - is what restores progress granularity.
ALTER TABLE "trajectory_activities" ADD COLUMN "details" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "trajectory_activities" ADD COLUMN "gain" text;
