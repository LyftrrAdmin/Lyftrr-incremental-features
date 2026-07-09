-- P3-BE-04: 100ms video session lifecycle timestamps.
-- Room id already exists on sessions; webhooks need durable start/end times.

ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "started_at" timestamp;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "ended_at" timestamp;
