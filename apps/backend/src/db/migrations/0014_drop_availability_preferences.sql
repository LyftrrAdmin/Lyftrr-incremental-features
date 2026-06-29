-- Contract step of the availability redesign. 0015 already backfilled
-- availability_preferences into user_settings (timezone + max_sessions_per_week)
-- and availability_windows (days_of_week × tier). All readers (onboarding, admin
-- lifter detail, user reset) now use the new tables, so the old table is dropped.
DROP TABLE IF EXISTS "availability_preferences";
