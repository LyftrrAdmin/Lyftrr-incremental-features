#!/usr/bin/env bash
# Run on the VPS from the repository root after cloning `develop`.
# Starts backend, frontend, Caddy (proxy), and FastAPI AI — not the compose Postgres service.
# Configure apps/AI/.env DATABASE_URL to your hosted Postgres (compose Postgres uses profile ai-db).
# GCP mount: set GOOGLE_CREDENTIALS_HOST_FILE in infra/.env (project dir for this compose file).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

FRONTEND_ENV="${ROOT}/apps/frontend/.env"
if [[ ! -f "$FRONTEND_ENV" ]]; then
  echo "Missing ${FRONTEND_ENV} (NEXT_PUBLIC_* for Next build + Clerk publishable key)." >&2
  exit 1
fi

git fetch origin develop
git checkout develop
git pull --ff-only origin develop

# --env-file: supplies NEXT_PUBLIC_* for compose build.args (inlined at next build) and matches runtime env_file.
# --force-recreate: new containers every deploy (pick up image + env changes reliably)
docker compose -f infra/docker-compose.yml --env-file "$FRONTEND_ENV" --profile web --profile proxy --profile ai up -d --build --force-recreate --remove-orphans
