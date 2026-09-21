-- Ladder shape as data, replacing the hardcoded is_management_track predicate.
-- Open vocabulary ('ic' | 'management' | 'specialist' | ...) on purpose: a new
-- ladder shape must not require a migration. Apply after 012.

ALTER TABLE role_tracks
  ADD COLUMN IF NOT EXISTS ladder_kind TEXT NOT NULL DEFAULT 'ic';

UPDATE role_tracks
   SET ladder_kind = 'management'
 WHERE track_id = 'engineering_management'
   AND ladder_kind <> 'management';
