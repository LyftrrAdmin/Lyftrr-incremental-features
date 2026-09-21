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

# Migrations are DISCOVERED, not listed.
#
# This used to be a hardcoded list, and that list silently swallowed four
# migrations: a file added to infra/sql/ simply never ran, with no error,
# because nothing here referenced it. It also broke outright -- a list entry
# added without its line-continuation backslash made this whole script a
# syntax error, which the migrate job would hit before applying anything.
#
# Numeric prefix order is the apply order, which is what the `sort -V` gives
# us (and why 002..019 must keep their zero padding).
#
# SKIPPED, deliberately:
#   bootstrap-pgvector.sql  applied first, by name, below -- extensions before tables
#   008_taxonomy_and_trajectory_skill_links.sql  superseded by 015; never applied
#   010_trajectory_activities.sql  duplicates Drizzle's 0024; Node owns that table
#
# Anything else in infra/sql/ runs. Adding a migration means adding a file.
SKIP_MIGRATIONS="008_taxonomy_and_trajectory_skill_links.sql 010_trajectory_activities.sql"

apply_migration() {
  f="$1"
  p="$MIG_DIR/$f"
  if [ ! -f "$p" ]; then
    echo "warning: migration file not found: $p (skipping)" >&2
    return 0
  fi
  echo "Applying migration: $f"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$p"
}

# Extensions before tables.
apply_migration bootstrap-pgvector.sql

applied=0
for p in $(ls "$MIG_DIR"/[0-9]*.sql 2>/dev/null | sort -V); do
  f=$(basename "$p")
  case " $SKIP_MIGRATIONS " in
    *" $f "*)
      echo "Skipping migration (superseded or owned elsewhere): $f"
      continue
      ;;
  esac
  apply_migration "$f"
  applied=$((applied + 1))
done

if [ "$applied" -eq 0 ]; then
  echo "error: no migrations found in $MIG_DIR -- expected at least one." >&2
  exit 1
fi
echo "Applied $applied migration(s) from $MIG_DIR."

if [ -f /app/scripts/seed_role_taxonomy.py ]; then
  echo "Seeding role taxonomy (role_tracks / role_levels / role_aliases)..."
  python /app/scripts/seed_role_taxonomy.py
fi

if [ -f /app/scripts/seed_role_level_skills.py ]; then
  echo "Seeding role_level_skills expectations..."
  python /app/scripts/seed_role_level_skills.py
fi

exec "$@"
