-- Re-base curated `seniority_rank` onto ONE global band shared by every track.
--
-- Supersedes the curated arm of 014 (deleted there; see the note in that file).
-- 014 set seniority_rank = ordinal, and `ordinal` is track-local -- it restarts
-- at 1 in every track and is only a UNIQUE (track_id, ordinal) allocation key.
-- That made an Engineering Manager exactly as senior as a fresh graduate and
-- three rungs junior to a Principal Engineer, on the column that every
-- cross-track seniority comparison now reads (filter_horizontal's overshoot
-- bound since 7801aa3, and the identity leg of the three-leg match score).
--
-- The band, used by curated levels, synthesized levels and the synthesis prompt
-- alike:
--
--   1  entry / graduate
--   2  mid
--   3  senior
--   4  staff / lead
--   5  principal / senior manager
--   6  director
--   7  VP
--   8  C-level
--
-- Placement is a judgement per level, written out here rather than computed
-- from anything. The reasoning is recorded per level in
-- docs/role-seniority-and-exec-levels-spec.md section 3. The two that matter
-- most: Engineering Manager sits at 4, LEVEL WITH Staff Engineer and one rung
-- below Principal Engineer (the standard dual-ladder equivalence); Product and
-- Program Manager sit at 3, level with a Senior Software Engineer.
--
-- A rung may be unoccupied on a given ladder. product_ic_eng has no level at
-- band 2 because the taxonomy has no distinct mid rung there -- "Software
-- Engineer II" is an alias of the Senior level, not a level. The distance
-- between two rungs is a statement about seniority, not about row count.
--
-- `ordinal` is deliberately untouched.
--
-- Idempotent and re-runnable: the values are explicit and there is NO
-- `seniority_rank IS NULL` guard, because this migration must CORRECT the
-- track-local values 014 already wrote into the local and staging databases,
-- not merely fill blanks. A second run rewrites the same values.
--
-- Synthetic levels need no UPDATE. The v1 synthesis prompt's `ordinal_hint`
-- scale ("1 entry, 2 early, 3 mid, 4 senior, 5 principal or above") is the
-- band's bottom five rungs one for one, so 014's synthetic backfill already
-- wrote band values. Its only defect is the open-ended top bucket, which caps
-- a v1-synthesized exec title at 5; prompt v2 emits the full 1-8 band directly
-- so no new row can land on the truncated scale. See spec section 4.
--
-- Apply after 014.

UPDATE role_levels AS l
   SET seniority_rank = v.rank
  FROM (
        VALUES
          ('product_ic_eng.sde_1', 1),             -- Software Engineer I
          ('product_ic_eng.sde_2', 3),             -- Senior Software Engineer
          ('product_ic_eng.sde_3', 4),             -- Staff Engineer
          ('product_ic_eng.sde_4', 5),             -- Principal Engineer
          ('engineering_management.em', 4),        -- Engineering Manager
          ('product_management.pm', 3),            -- Product Manager
          ('program_management.pmo', 3),           -- Program Manager
          ('analytics_ic.analyst', 1),             -- Data Analyst
          ('analytics_ic.data_scientist', 2),      -- Data Scientist
          ('it_services_ic.systems_engineer', 1),  -- Systems Engineer
          ('it_services_ic.product_engineer', 2)   -- Software Engineer
       ) AS v(level_id, rank)
 WHERE l.level_id = v.level_id
   AND l.seniority_rank IS DISTINCT FROM v.rank;

-- Verify (expect 11 rows, none NULL, none equal to a track-local position):
--   SELECT track_id, level_id, ordinal, seniority_rank, canonical_title
--     FROM role_levels
--    WHERE COALESCE(is_synthetic, false) = false
--    ORDER BY seniority_rank, track_id;
