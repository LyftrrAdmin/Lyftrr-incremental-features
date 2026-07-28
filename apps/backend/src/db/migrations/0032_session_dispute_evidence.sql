-- Optional evidence upload for Raise Dispute — private-bucket object key, same
-- pattern as support_tickets.attachment_key (never a bare URL, only reachable
-- via a short-lived signed URL).

ALTER TABLE "session_disputes" ADD COLUMN IF NOT EXISTS "evidence_key" text;
