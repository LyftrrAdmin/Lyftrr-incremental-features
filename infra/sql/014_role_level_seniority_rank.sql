-- Seniority, separate from `ordinal`. For synthetic levels `ordinal` is only an
-- allocation counter (synthetic_level_writer._allocate_ordinal), so reading it
-- as seniority misorders every LLM-synthesized ladder.
--
-- ordinal_hint is not a column: role_level_synthesis stores the whole validated
-- LLM response in raw_response JSONB, so this recovers seniority for every
-- already-synthesized level with no re-synthesis and no LLM spend.
-- Apply after 013.

ALTER TABLE role_levels
  ADD COLUMN IF NOT EXISTS seniority_rank INTEGER;

-- Curated levels are NOT backfilled here. This migration originally carried an
-- `UPDATE ... SET seniority_rank = ordinal WHERE is_synthetic = false` arm, on
-- the belief that "for curated ladders ordinal already is seniority". It is
-- not: `ordinal` restarts at 1 in EVERY track, so that arm made an Engineering
-- Manager (engineering_management ordinal 1) exactly as senior as a fresh
-- graduate (product_ic_eng ordinal 1) and three rungs junior to a Principal
-- Engineer. Harmless while horizontal moves were unbounded; load-bearing from
-- the moment filter_horizontal gained a seniority bound.
--
-- The arm is DELETED rather than overridden by the migration that fixes it
-- (016_role_level_seniority_global_band.sql). 014 has never run in production,
-- and an override would leave the wrong value merely overwritten instead of
-- unreachable: a database bootstrapped through 014 and stopped before 016 --
-- a partial checkpoint restore, a hand-run migration, a fixture that applies
-- "the seniority migration" -- would silently receive track-local values,
-- which is a wrong answer that looks like a right one.
--
-- 016 sets all 11 curated ranks explicitly, on the global 1-8 band. Curated
-- rows are left NULL by this migration; NULL means unknown seniority, which
-- every caller already handles by skipping the comparison.

-- Synthetic levels: recover the hint the LLM already produced.
--
-- role_level_synthesis is keyed on normalized_title, NOT level_id, so one
-- level can carry several synthesis rows (two titles resolving to the same
-- canonical level) and a plain join would let an arbitrary -- or rejected --
-- row's ordinal_hint win, differently on each run. DISTINCT ON picks exactly
-- one row per level_id, newest first, and rejected rows are excluded outright.
-- Re-runnable: the `seniority_rank IS NULL` guard makes a second run a no-op,
-- and a run that follows a manual correction will not overwrite it.
UPDATE role_levels l
   SET seniority_rank = s.ordinal_hint
  FROM (
        SELECT DISTINCT ON (level_id)
               level_id,
               (raw_response ->> 'ordinal_hint')::int AS ordinal_hint
          FROM role_level_synthesis
         WHERE status <> 'rejected'          -- NOT NULL DEFAULT 'active' (011)
           AND raw_response ? 'ordinal_hint'
           AND (raw_response ->> 'ordinal_hint') ~ '^[0-9]+$'
         -- normalized_title breaks a created_at tie; it is the primary key,
         -- so the pick is total, not merely narrowed.
         ORDER BY level_id, created_at DESC, normalized_title
       ) s
 WHERE l.level_id = s.level_id
   AND COALESCE(l.is_synthetic, false) = true
   AND l.seniority_rank IS NULL;

-- Rows left NULL predate ordinal_hint or came from an older prompt_version.
-- They are treated as unknown seniority, never as ordinal. Report the count:
--   SELECT count(*) FROM role_levels WHERE seniority_rank IS NULL;
