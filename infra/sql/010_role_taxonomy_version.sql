-- Taxonomy provenance: which revision seeded the database, and which alias rows
-- were added at runtime rather than by the seed.
--
-- Without this, a resolved level cannot be attributed to a taxonomy revision:
-- the loader stamped the literal string "postgres" as its version, so a database
-- seeded from an older image looked identical to a current one. Apply after
-- 006_role_taxonomy.sql.

CREATE TABLE IF NOT EXISTS role_taxonomy_meta (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 'seed' for rows written by scripts/seed_role_taxonomy.py, 'editorial_queue'
-- for aliases applied from an approved proposal while the service is running.
ALTER TABLE role_aliases
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'seed';
