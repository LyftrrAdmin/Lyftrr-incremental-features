-- Real chat attachments for the Live Session screen. content becomes
-- nullable — an attachment-only message has no text. Private-bucket key,
-- never a bare URL — same pattern as dispute evidence / support tickets.

ALTER TABLE "session_messages" ALTER COLUMN "content" DROP NOT NULL;
ALTER TABLE "session_messages" ADD COLUMN IF NOT EXISTS "attachment_key" text;
ALTER TABLE "session_messages" ADD COLUMN IF NOT EXISTS "attachment_mime" text;
ALTER TABLE "session_messages" ADD COLUMN IF NOT EXISTS "attachment_filename" text;
