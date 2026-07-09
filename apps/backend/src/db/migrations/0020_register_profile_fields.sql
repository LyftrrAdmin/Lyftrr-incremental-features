-- Registration profile fields collected on /auth/register (Get Started screen).
-- Carried through Clerk unsafeMetadata at sign-up and synced into profiles by the
-- Clerk user.created webhook. Self-declared data — phone is NOT verified here
-- (Clerk phone verification is a separate, paid flow we haven't enabled).
ALTER TABLE "profiles"
  ADD COLUMN IF NOT EXISTS "phone" text,
  ADD COLUMN IF NOT EXISTS "date_of_birth" date,
  ADD COLUMN IF NOT EXISTS "gender" text,
  ADD COLUMN IF NOT EXISTS "languages" json DEFAULT '[]'::json;
