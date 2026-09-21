-- Renaming an enum value in place (metadata-only, no data rewrite) instead of
-- drizzle-kit's default drop-type/recreate-type/re-cast diff, which would
-- reject any existing row currently sitting in this status (its old label is
-- gone from the freshly recreated type before the row gets cast back).
-- RENAME VALUE keeps the same underlying enum slot, so existing rows, the
-- partial indexes below, and any other stored expression referencing this
-- value all keep working with zero data migration needed.
ALTER TYPE "public"."session_status" RENAME VALUE 'PENDING_RISER_CONFIRMATION' TO 'PENDING_RESCHEDULE_CONFIRMATION';--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "reschedule_proposed_by" uuid;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_reschedule_proposed_by_users_id_fk" FOREIGN KEY ("reschedule_proposed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
