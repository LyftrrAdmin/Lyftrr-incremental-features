#!/usr/bin/env bash
# Easy local boot for the FastAPI AI service (docker compose --profile ai-db --profile ai).
# Run from anywhere: ./infra/local-deploy.sh   or   bash infra/local-deploy.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE="$ROOT/infra/docker-compose.yml"
AI_ENV="$ROOT/apps/AI/.env"
AI_ENV_EXAMPLE="$ROOT/apps/AI/.env.example"

POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-lyftrr}"
# Published to the host for psql / GUI tools — container listens on 5432 inside the compose network.
POSTGRES_PORT="${POSTGRES_PORT:-5433}"

WITH_POSTGRES=false
INIT_SQL=false
SEED=false

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

  Starts Postgres + Redis + FastAPI ai + Celery worker (no Node backend build):
    docker compose -f infra/docker-compose.yml --profile ai-db --profile ai up -d --build postgres redis ai ai-celery

  AI containers use DATABASE_URL with hostname postgres (same Docker network), not host.docker.internal.

Options:
  --postgres     After DB is up, apply infra/sql (bootstrap + career_trajectories)
  --init-sql     Apply infra/sql only (starts compose postgres if needed)
  --seed         Run scripts/seed_trajectories.py after services are up
  -h, --help     Show this help

Environment (optional):
  POSTGRES_PASSWORD    (default: postgres)
  POSTGRES_DB          (default: lyftrr)
  POSTGRES_PORT        Host port → container 5432 (default: 5433)
  AI_PORT              Published AI port (default: 8000)

Typical first-time local run:
  $(basename "$0") --postgres --seed

Then open http://localhost:\${AI_PORT:-8000}

If you still run an old standalone container lyftrr-postgres on port \$POSTGRES_PORT, stop/remove it so compose can bind the port.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --postgres) WITH_POSTGRES=true; shift ;;
    --init-sql) INIT_SQL=true; shift ;;
    --seed) SEED=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

cd "$ROOT"

if [[ ! -f "$COMPOSE" ]]; then
  echo "error: compose file not found: $COMPOSE" >&2
  exit 1
fi

if [[ ! -f "$AI_ENV_EXAMPLE" ]]; then
  echo "error: missing $AI_ENV_EXAMPLE" >&2
  exit 1
fi

if [[ ! -f "$AI_ENV" ]]; then
  cp "$AI_ENV_EXAMPLE" "$AI_ENV"
  echo "Created $AI_ENV (from .env.example)"
fi

# Compose loads env_file paths for every service in infra/docker-compose.yml, even when only the
# `ai` profile runs — missing backend/frontend .env files abort the whole command.
ensure_compose_env_files() {
  local b="$ROOT/apps/backend/.env"
  local be="$ROOT/apps/backend/.env.example"
  if [[ ! -f "$b" && -f "$be" ]]; then
    cp "$be" "$b"
    echo "Created $b (from .env.example) — needed so compose can parse the stack file"
  fi
  local f="$ROOT/apps/frontend/.env"
  local fe="$ROOT/apps/frontend/.env.example"
  if [[ ! -f "$f" && -f "$fe" ]]; then
    cp "$fe" "$f"
    echo "Created $f (from .env.example) — needed so compose can parse the stack file"
  fi
}
ensure_compose_env_files

write_ai_env_database_url_compose_postgres() {
  local dsn="postgresql://postgres:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}"
  if grep -q '^DATABASE_URL=' "$AI_ENV"; then
    sed -i.bak "s|^DATABASE_URL=.*|DATABASE_URL=${dsn}|" "$AI_ENV" && rm -f "${AI_ENV}.bak"
  else
    printf '\nDATABASE_URL=%s\n' "$dsn" >>"$AI_ENV"
  fi
  echo "Set DATABASE_URL in apps/AI/.env → ${dsn}"
}

sync_ai_env_for_compose_postgres() {
  if [[ "$WITH_POSTGRES" == true ]]; then
    write_ai_env_database_url_compose_postgres
    return 0
  fi
  if grep -qE '^DATABASE_URL=.*@postgres:5432/' "$AI_ENV" 2>/dev/null; then
    return 0
  fi
  if grep -qE '^DATABASE_URL=.*(host\.docker\.internal|@HOST:)' "$AI_ENV" 2>/dev/null; then
    write_ai_env_database_url_compose_postgres
    echo "(Replaced host.docker.internal / HOST placeholder — use hostname postgres on the compose network.)"
  fi
}

sync_ai_env_for_compose_postgres

# Bind-mount requires a host FILE; missing paths become directories and break ai startup.
# shellcheck source=/dev/null
source "$SCRIPT_DIR/scripts/ensure-gcp-credentials-file.sh"
ensure_gcp_credentials_file

wait_for_compose_postgres() {
  echo "Waiting for compose service postgres..."
  local i
  for i in $(seq 1 90); do
    if docker compose -f "$COMPOSE" --profile ai-db exec -T postgres pg_isready -U postgres -d "$POSTGRES_DB" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "error: postgres service did not become ready in time" >&2
  exit 1
}

if [[ "$WITH_POSTGRES" == true ]]; then
  if ! docker info >/dev/null 2>&1; then
    echo "error: docker is not running or not reachable" >&2
    exit 1
  fi
  INIT_SQL=true
fi

if [[ "$INIT_SQL" == true ]]; then
  if ! docker info >/dev/null 2>&1; then
    echo "error: docker is not running or not reachable" >&2
    exit 1
  fi
  echo "Starting compose postgres (if needed)..."
  docker compose -f "$COMPOSE" --profile ai-db up -d postgres
  wait_for_compose_postgres
  echo "Applying infra/sql/*.sql via compose exec postgres..."
  docker compose -f "$COMPOSE" --profile ai-db exec -T postgres psql -U postgres -d "$POSTGRES_DB" <"$ROOT/infra/sql/bootstrap-pgvector.sql"
  docker compose -f "$COMPOSE" --profile ai-db exec -T postgres psql -U postgres -d "$POSTGRES_DB" <"$ROOT/infra/sql/002_career_trajectories.sql"
  docker compose -f "$COMPOSE" --profile ai-db exec -T postgres psql -U postgres -d "$POSTGRES_DB" <"$ROOT/infra/sql/003_career_trajectories_title_trgm.sql"
  docker compose -f "$COMPOSE" --profile ai-db exec -T postgres psql -U postgres -d "$POSTGRES_DB" <"$ROOT/infra/sql/004_career_trajectories_is_generated.sql"
  docker compose -f "$COMPOSE" --profile ai-db exec -T postgres psql -U postgres -d "$POSTGRES_DB" <"$ROOT/infra/sql/005_career_trajectories_embedding_hnsw.sql"
  docker compose -f "$COMPOSE" --profile ai-db exec -T postgres psql -U postgres -d "$POSTGRES_DB" <"$ROOT/infra/sql/006_role_taxonomy.sql"
  docker compose -f "$COMPOSE" --profile ai-db exec -T postgres psql -U postgres -d "$POSTGRES_DB" <"$ROOT/infra/sql/007_career_trajectories_sparse_embedding.sql"
fi

echo "Building and starting postgres + redis + ai + ai-celery (Node backend/frontend use profile web — not started here)..."
docker compose -f "$COMPOSE" --profile ai-db --profile ai up -d --build postgres redis ai ai-celery

AI_URL_PORT="${AI_PORT:-8000}"
echo "AI API: http://localhost:${AI_URL_PORT}"

if [[ "$SEED" == true ]]; then
  echo "Seeding career_trajectories..."
  docker compose -f "$COMPOSE" --profile ai run --rm ai python scripts/seed_trajectories.py
fi

echo "Done."
