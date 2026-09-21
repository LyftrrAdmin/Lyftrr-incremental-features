-- Cached realism verdicts: one row per (current title, target title, timeline
-- band) shape, not per user and not per request.
--
-- This table is part of the design, not an optimisation (see
-- docs/realism-llm-decision-spec.md Sec 2.4). Two reasons, in order:
--
--   1. STABILITY. The realism verdict is shown to the Riser as a fact about
--      their goal. Without a cache the same profile can get "realistic" on one
--      page load and "not realistic" on the next, and — since bfb7dbe — the
--      cards get re-targeted to a nearer goal on one of those loads and not the
--      other. A verdict that flips on refresh is worse than a wrong one.
--   2. LATENCY/COST. Realism sits on the blocking generate-paths path, so an
--      uncached decision is an LLM round trip on every request. Keyed by shape
--      it is one call per novel shape, globally.
--
-- Mirrors role_level_synthesis (011): a natural, readable primary key rather
-- than a hash, so a row can be found and inspected by the titles that produced
-- it. ``prompt_version`` is part of the key so changing the prompt invalidates
-- by construction instead of by a manual purge.
--
-- Apply after 017_exec_role_levels.sql.

CREATE TABLE IF NOT EXISTS aspiration_realism_verdict (
  normalized_current_title TEXT NOT NULL,
  normalized_target_title  TEXT NOT NULL,
  timeline_band            TEXT NOT NULL,
  prompt_version           TEXT NOT NULL,
  realistic                BOOLEAN NOT NULL,
  typical_months_min       INTEGER,
  typical_months_max       INTEGER,
  nearer_role              TEXT,
  confidence               TEXT NOT NULL
    CHECK (confidence IN ('low', 'medium', 'high')),
  model                    TEXT NOT NULL,
  raw_response             JSONB,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (
    normalized_current_title,
    normalized_target_title,
    timeline_band,
    prompt_version
  )
);

CREATE INDEX IF NOT EXISTS idx_aspiration_realism_verdict_created
  ON aspiration_realism_verdict (created_at DESC);
