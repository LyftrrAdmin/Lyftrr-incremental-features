-- The nearer role needs its OWN horizon.
--
-- The reality check offers a nearer, more attainable step when a goal is
-- judged unrealistic, and — since bfb7dbe — the cards are re-targeted to it.
-- The suggestion's timelineLabel was built from typical_months_min/max, which
-- are the months for the FULL ASPIRATION, so the "near-term" step inherited the
-- long horizon of the thing it was meant to be a nearer alternative to.
--
-- Measured live across all three scenarios where the reality check fired:
--
--   Marketing Analyst -> CMO      near step "Marketing Analytics Manager"  8-12 years
--   Junior SWE        -> CTO      near step "Engineering Manager"         10-15 years
--   Registered Nurse  -> Banker   near step "Healthcare Financial Analyst"  3-5 years
--
-- identical to typicalTimelineLabel every time. A next step captioned as taking
-- longer than the goal it is a step toward is self-refuting advice, and it is
-- the headline of the Reality Check modal.
--
-- Nullable: a verdict where the goal IS realistic carries no nearer role, and
-- a model that omits the pair must leave the label absent rather than have a
-- wrong one fabricated for it.
--
-- PROMPT_VERSION moves to v2 in the same change, so no pre-existing row is read
-- back through the new shape — the columns are only ever populated by verdicts
-- produced by the prompt that asks for them.
--
-- Apply after 018_aspiration_realism_verdict.sql.

ALTER TABLE aspiration_realism_verdict
  ADD COLUMN IF NOT EXISTS nearer_role_months_min INTEGER,
  ADD COLUMN IF NOT EXISTS nearer_role_months_max INTEGER;
