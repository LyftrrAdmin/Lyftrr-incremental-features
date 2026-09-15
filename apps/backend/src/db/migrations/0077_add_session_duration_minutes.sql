ALTER TABLE "sessions" ADD COLUMN "duration_minutes" integer;--> statement-breakpoint
-- One-time backfill for existing sessions from the offering they were booked
-- through — after this, duration_minutes is the column of record and the
-- service_offerings join is never needed for this purpose again. Sessions
-- whose offering_id is already null (never set, or nulled by a since-deleted
-- offering) have no source to backfill from and stay null — genuinely
-- unrecoverable, not a bug in this backfill.
UPDATE "sessions" s
SET "duration_minutes" = so."duration_minutes"
FROM "service_offerings" so
WHERE s."offering_id" = so."id" AND s."duration_minutes" IS NULL;