-- Cached adjudication verdicts: one row per (title, candidate shortlist) shape,
-- not per user and not per request.
--
-- Mirrors aspiration_realism_verdict (018): a natural, readable primary key
-- rather than a hash of everything, so a row can be found and inspected by the
-- title that produced it. ``prompt_version`` is part of the key so changing the
-- prompt invalidates by construction instead of by a manual purge.
--
-- The shortlist fingerprint is part of the key because the same title against a
-- different candidate set is a different question: a taxonomy that gains a level
-- must not keep serving an answer that was chosen from the old list.
--
-- ``chosen_level_id`` is nullable on purpose -- "none of these fits" is a real
-- verdict and must be cached, otherwise every request re-asks the question the
-- model already declined.
--
-- Apply after 019_realism_nearer_role_months.sql.

CREATE TABLE IF NOT EXISTS role_resolution_adjudication (
  normalized_title      TEXT NOT NULL,
  shortlist_fingerprint TEXT NOT NULL,
  prompt_version        TEXT NOT NULL,
  chosen_level_id       TEXT,
  confidence            TEXT NOT NULL
    CHECK (confidence IN ('low', 'medium', 'high')),
  reason                TEXT,
  model                 TEXT NOT NULL,
  raw_response          JSONB,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (normalized_title, shortlist_fingerprint, prompt_version)
);

CREATE INDEX IF NOT EXISTS idx_role_resolution_adjudication_created
  ON role_resolution_adjudication (created_at DESC);
