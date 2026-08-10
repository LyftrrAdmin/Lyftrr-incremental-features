-- Deliberate no-op. Re-syncs the drizzle-kit snapshot chain: 0039's snapshot
-- had prevId pointing at the root sentinel instead of 0009's snapshot id,
-- creating a second "root" that `drizzle-kit generate` reports as a collision;
-- and 0046/0047 (trajectory_reality_checks, skill_search_events) were never
-- given their own snapshots, so the chain's tip was still 0045. Both tables
-- already exist in every environment via 0046/0047 — this migration does not
-- create them again. It exists only so a correct 0048_snapshot.json (chained
-- from 0045, matching the real current schema) becomes the chain's tip.
SELECT 1;
