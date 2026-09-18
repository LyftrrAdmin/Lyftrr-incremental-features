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

-- Curated levels: ordinal already is seniority.
UPDATE role_levels
   SET seniority_rank = ordinal
 WHERE COALESCE(is_synthetic, false) = false
   AND seniority_rank IS NULL;

-- Synthetic levels: recover the hint the LLM already produced.
UPDATE role_levels l
   SET seniority_rank = (s.raw_response ->> 'ordinal_hint')::int
  FROM role_level_synthesis s
 WHERE l.level_id = s.level_id
   AND COALESCE(l.is_synthetic, false) = true
   AND l.seniority_rank IS NULL
   AND s.raw_response ? 'ordinal_hint'
   AND (s.raw_response ->> 'ordinal_hint') ~ '^[0-9]+$';

-- Rows left NULL predate ordinal_hint or came from an older prompt_version.
-- They are treated as unknown seniority, never as ordinal. Report the count:
--   SELECT count(*) FROM role_levels WHERE seniority_rank IS NULL;
