-- Recovers the drizzle-kit snapshot chain. apps/backend/src/db/migrations/meta/
-- was missing snapshot files for 0006-0008 and 0010-0038 (only 0000-0005 and
-- 0009 were ever committed), so `drizzle-kit generate` had no accurate "current
-- schema" baseline to diff against and treated ~30 migrations' worth of tables
-- as ambiguous create/rename drift. This migration is a deliberate no-op — the
-- database is already at the state meta/0039_snapshot.json describes (verified
-- against the live dev DB's session_status enum, sessions table, and
-- drizzle.__drizzle_migrations before writing it) — it exists only to give
-- future `drizzle-kit generate` runs a correct, present snapshot to diff from.
SELECT 1;
