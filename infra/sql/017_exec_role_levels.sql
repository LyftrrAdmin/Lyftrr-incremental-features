-- Executive levels: the management ladders now run up to C-level.
--
-- They EXTEND the existing management tracks rather than forming a separate
-- C-suite track, and that is the load-bearing decision. Seniority comparison
-- and movement classification both require candidates to share a `track_id`:
-- movement_classify.classify_movement returns HORIZONTAL for ANY
-- `start.track_id != target.track_id` BEFORE it looks at seniority, and
-- filter_vertical drops every candidate whose target track differs from the
-- start track. A standalone `c_suite` track would therefore make every
-- promotion into it classify HORIZONTAL and route it to filter_horizontal --
-- the path that had no seniority bound at all until 7801aa3. Sharing the track
-- keeps EM -> CTO VERTICAL, with a real four-rung gap the vertical filters can
-- apply.
--
--   engineering_management: Engineering Manager (4) -> Director of Engineering
--                           (6) -> VP Engineering (7) -> CTO (8)
--   product_management:     Product Manager (3) -> Director of Product (6)
--                           -> VP Product (7) -> CPO (8)
--
-- Band 5 is deliberately unoccupied on both: neither ladder has a "Senior
-- Engineering Manager" or "Group PM" level, and inventing one to make the band
-- dense would be inventing a level no alias resolves to. The 4 -> 6 gap is a
-- true statement: a Director is two rungs above a first-line manager.
--
-- CEO and COO are NOT added. They belong to no function ladder, so wherever
-- they were placed reaching one would classify HORIZONTAL and contribute no
-- ordering information; and their role_level_skills expectations would be
-- invented rather than observed, which the synthesis contract explicitly calls
-- worse than no skill set. See docs/role-seniority-and-exec-levels-spec.md
-- section 7.2.
--
-- `product_management` is promoted to ladder_kind='management': it now holds
-- Director, VP and CPO, which is what movement_to_transition_type reads to
-- return 'ic_to_management' and what aspiration_realism._is_step_down reads to
-- recognise a move off a management ladder. `engineering_management` already
-- carried it. `program_management` is left 'ic' -- no management level was
-- added there.
--
-- Fully idempotent: every statement is ON CONFLICT DO UPDATE, so a re-run
-- reconciles rather than fails. Apply after 016.

-- The two tracks must EXIST before the levels below can reference them.
--
-- `role_levels.track_id` carries `REFERENCES role_tracks(track_id)` when the AI's
-- own 006 created the table, and the only thing that populates `role_tracks` is
-- `scripts/seed_role_taxonomy.py` — which docker-entrypoint.sh runs AFTER the
-- entire migration loop. On an existing prod/staging database the rows are already
-- seeded so the INSERT below is a no-op; on any empty database (rebuilt staging, a
-- new environment, a local `--profile ai-db` volume) their absence raised 23503 and
-- killed the migrate job. `display_name` is the only other NOT NULL column on
-- role_tracks (006) and it has no default, so it is supplied here; `industry`,
-- `function`, `is_synthetic` and `ladder_kind` are nullable or defaulted.
-- seed_role_taxonomy.py remains authoritative for the display names.
INSERT INTO role_tracks (track_id, display_name)
VALUES ('engineering_management', 'Engineering Management'),
       ('product_management', 'Product Management')
    ON CONFLICT (track_id) DO NOTHING;

UPDATE role_tracks
   SET ladder_kind = 'management'
 WHERE track_id IN ('engineering_management', 'product_management')
   AND ladder_kind IS DISTINCT FROM 'management';

INSERT INTO role_levels (level_id, track_id, ordinal, seniority_rank, canonical_title, is_synthetic)
SELECT v.level_id, v.track_id, v.ordinal, v.seniority_rank, v.canonical_title, false
  FROM (
        VALUES
          ('engineering_management.director', 'engineering_management', 2, 6, 'Director of Engineering'),
          ('engineering_management.vp_eng', 'engineering_management', 3, 7, 'VP Engineering'),
          ('engineering_management.cto', 'engineering_management', 4, 8, 'Chief Technology Officer'),
          ('product_management.director', 'product_management', 2, 6, 'Director of Product'),
          ('product_management.vp_product', 'product_management', 3, 7, 'VP Product'),
          ('product_management.cpo', 'product_management', 4, 8, 'Chief Product Officer')
       ) AS v(level_id, track_id, ordinal, seniority_rank, canonical_title)
    ON CONFLICT (level_id) DO UPDATE
   SET track_id        = EXCLUDED.track_id,
       ordinal         = EXCLUDED.ordinal,
       seniority_rank  = EXCLUDED.seniority_rank,
       canonical_title = EXCLUDED.canonical_title;

INSERT INTO role_aliases (level_id, alias, alias_normalized)
SELECT v.level_id, v.alias, v.alias_normalized
  FROM (
        VALUES
          ('engineering_management.director', 'Director of Engineering', 'directorofengineering'),
          ('engineering_management.director', 'Engineering Director', 'engineeringdirector'),
          ('engineering_management.director', 'Director, Engineering', 'directorengineering'),
          ('engineering_management.director', 'Head of Engineering', 'headofengineering'),
          ('engineering_management.director', 'Senior Engineering Manager', 'seniorengineeringmanager'),
          ('engineering_management.director', 'Director of Software Engineering', 'directorofsoftwareengineering'),
          ('engineering_management.director', 'Director of Technology', 'directoroftechnology'),
          ('engineering_management.vp_eng', 'VP Engineering', 'vpengineering'),
          ('engineering_management.vp_eng', 'VP of Engineering', 'vpofengineering'),
          ('engineering_management.vp_eng', 'Vice President of Engineering', 'vicepresidentofengineering'),
          ('engineering_management.vp_eng', 'Vice President Engineering', 'vicepresidentengineering'),
          ('engineering_management.vp_eng', 'SVP Engineering', 'svpengineering'),
          ('engineering_management.vp_eng', 'SVP of Engineering', 'svpofengineering'),
          ('engineering_management.vp_eng', 'Senior Director of Engineering', 'seniordirectorofengineering'),
          ('engineering_management.cto', 'Chief Technology Officer', 'chieftechnologyofficer'),
          ('engineering_management.cto', 'CTO', 'cto'),
          ('engineering_management.cto', 'Chief Technical Officer', 'chieftechnicalofficer'),
          ('engineering_management.cto', 'Chief Technology and Product Officer', 'chieftechnologyandproductofficer'),
          ('engineering_management.cto', 'VP of Technology', 'vpoftechnology'),
          ('engineering_management.cto', 'Head of Technology', 'headoftechnology'),
          ('engineering_management.cto', 'Co-founder and CTO', 'cofounderandcto'),
          ('product_management.director', 'Director of Product', 'directorofproduct'),
          ('product_management.director', 'Director of Product Management', 'directorofproductmanagement'),
          ('product_management.director', 'Product Director', 'productdirector'),
          ('product_management.director', 'Director, Product', 'directorproduct'),
          ('product_management.director', 'Head of Product', 'headofproduct'),
          ('product_management.director', 'Group Product Manager', 'groupproductmanager'),
          ('product_management.vp_product', 'VP Product', 'vpproduct'),
          ('product_management.vp_product', 'VP of Product', 'vpofproduct'),
          ('product_management.vp_product', 'Vice President of Product', 'vicepresidentofproduct'),
          ('product_management.vp_product', 'Vice President Product', 'vicepresidentproduct'),
          ('product_management.vp_product', 'SVP Product', 'svpproduct'),
          ('product_management.vp_product', 'Senior Director of Product', 'seniordirectorofproduct'),
          ('product_management.vp_product', 'VP, Product Management', 'vpproductmanagement'),
          ('product_management.cpo', 'Chief Product Officer', 'chiefproductofficer'),
          ('product_management.cpo', 'CPO', 'cpo'),
          ('product_management.cpo', 'Chief Product and Technology Officer', 'chiefproductandtechnologyofficer'),
          ('product_management.cpo', 'Head of Product and Design', 'headofproductanddesign')
       ) AS v(level_id, alias, alias_normalized)
    ON CONFLICT (level_id, alias_normalized) DO UPDATE
   SET alias = EXCLUDED.alias;

-- Expectations are not optional. Without a role_level_skills row the readiness
-- leg returns None for anything targeting the level, and the three-leg match
-- score silently collapses to identity alone.
INSERT INTO role_level_skills (level_id, skill_key, importance, min_proficiency, source)
SELECT v.level_id, v.skill_key, v.importance, v.min_proficiency, 'seed'
  FROM (
        VALUES
          ('engineering_management.director', 'team_leadership', 'core', 2),
          ('engineering_management.director', 'stakeholder_mgmt', 'core', 2),
          ('engineering_management.director', 'strategic_thinking', 'core', 2),
          ('engineering_management.director', 'change_management', 'nice_to_have', 1),
          ('engineering_management.director', 'mentoring', 'nice_to_have', 2),
          ('engineering_management.vp_eng', 'team_leadership', 'core', 3),
          ('engineering_management.vp_eng', 'strategic_thinking', 'core', 3),
          ('engineering_management.vp_eng', 'stakeholder_mgmt', 'core', 2),
          ('engineering_management.vp_eng', 'change_management', 'core', 2),
          ('engineering_management.vp_eng', 'decision_making', 'nice_to_have', 2),
          ('engineering_management.cto', 'strategic_thinking', 'core', 3),
          ('engineering_management.cto', 'team_leadership', 'core', 3),
          ('engineering_management.cto', 'system_design', 'core', 3),
          ('engineering_management.cto', 'stakeholder_mgmt', 'core', 3),
          ('engineering_management.cto', 'business_dev', 'nice_to_have', 2),
          ('engineering_management.cto', 'public_speaking', 'nice_to_have', 2),
          ('product_management.director', 'product_management', 'core', 2),
          ('product_management.director', 'stakeholder_mgmt', 'core', 2),
          ('product_management.director', 'strategic_thinking', 'core', 2),
          ('product_management.director', 'team_leadership', 'core', 2),
          ('product_management.director', 'analytics_thinking', 'nice_to_have', 2),
          ('product_management.vp_product', 'product_management', 'core', 3),
          ('product_management.vp_product', 'strategic_thinking', 'core', 3),
          ('product_management.vp_product', 'team_leadership', 'core', 2),
          ('product_management.vp_product', 'stakeholder_mgmt', 'core', 2),
          ('product_management.vp_product', 'change_management', 'nice_to_have', 2),
          ('product_management.cpo', 'strategic_thinking', 'core', 3),
          ('product_management.cpo', 'product_management', 'core', 3),
          ('product_management.cpo', 'team_leadership', 'core', 3),
          ('product_management.cpo', 'business_dev', 'core', 2),
          ('product_management.cpo', 'public_speaking', 'nice_to_have', 2),
          ('product_management.cpo', 'analytics_thinking', 'nice_to_have', 2)
       ) AS v(level_id, skill_key, importance, min_proficiency)
    ON CONFLICT (level_id, skill_key) DO UPDATE
   SET importance      = EXCLUDED.importance,
       min_proficiency = EXCLUDED.min_proficiency;

-- Verify:
--   SELECT track_id, ordinal, seniority_rank, canonical_title
--     FROM role_levels
--    WHERE track_id IN ('engineering_management', 'product_management')
--    ORDER BY track_id, seniority_rank;
