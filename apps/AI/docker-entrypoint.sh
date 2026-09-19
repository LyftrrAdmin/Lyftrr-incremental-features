#!/bin/sh
# Apply idempotent SQL from /app/migrations/sql before starting the API (Docker Compose / prod).
# Requires postgresql-client (psql). Set SKIP_DB_MIGRATIONS=1 to bypass.

set -e

if [ "${SKIP_DB_MIGRATIONS:-}" = "true" ] || [ "${SKIP_DB_MIGRATIONS:-}" = "1" ]; then
  exec "$@"
fi

if [ -z "${DATABASE_URL:-}" ]; then
  exec "$@"
fi

MIG_DIR="${MIGRATIONS_DIR:-/app/migrations/sql}"
if [ ! -d "$MIG_DIR" ]; then
  exec "$@"
fi

echo "Waiting for database (pg_isready)..."
i=0
while [ "$i" -lt 60 ]; do
  if pg_isready -d "$DATABASE_URL" >/dev/null 2>&1; then
    echo "Database is accepting connections."
    break
  fi
  i=$((i + 1))
  sleep 1
done
if ! pg_isready -d "$DATABASE_URL" >/dev/null 2>&1; then
  echo "error: database not reachable after 60s (check DATABASE_URL)." >&2
  exit 1
fi

# Order matters: extensions → table → indexes → optional columns.
for f in \
  bootstrap-pgvector.sql \
  002_career_trajectories.sql \
  003_career_trajectories_title_trgm.sql \
  004_career_trajectories_is_generated.sql \
  005_career_trajectories_embedding_hnsw.sql \
  006_role_taxonomy.sql \
  007_career_trajectories_sparse_embedding.sql \
  008_role_level_skills.sql \
  009_profile_role_resolution.sql \
  010_role_taxonomy_version.sql \
  011_synthetic_role_levels.sql \
  012_questionnaire_target_level.sql \
  013_role_track_ladder_kind.sql \
  014_role_level_seniority_rank.sql \
  015_orphaned_taxonomy_objects.sql \
  016_role_level_seniority_global_band.sql \
  017_exec_role_levels.sql \
  018_aspiration_realism_verdict.sql
  019_realism_nearer_role_months.sql
do
  p="$MIG_DIR/$f"
  if [ -f "$p" ]; then
    echo "Applying migration: $f"
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$p"
  else
    echo "warning: migration file not found: $p (skipping)" >&2
  fi
done

if [ -f /app/scripts/seed_role_taxonomy.py ]; then
  echo "Seeding role taxonomy (role_tracks / role_levels / role_aliases)..."
  python /app/scripts/seed_role_taxonomy.py
fi

if [ -f /app/scripts/seed_role_level_skills.py ]; then
  echo "Seeding role_level_skills expectations..."
  python /app/scripts/seed_role_level_skills.py
fi

exec "$@"
