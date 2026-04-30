#!/usr/bin/env bash
# Run on the VPS from the repository root after cloning `develop`.
# Starts backend, frontend, Caddy (proxy), and FastAPI AI — not the compose Postgres service.
# Configure apps/AI/.env DATABASE_URL to your hosted Postgres (compose Postgres uses profile ai-db).
# GCP mount: set GOOGLE_CREDENTIALS_HOST_FILE in infra/.env (project dir for this compose file).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

git fetch origin develop
git checkout develop
git pull --ff-only origin develop

# --force-recreate: new containers every deploy (pick up image + env changes reliably)
docker compose -f infra/docker-compose.yml --profile web --profile proxy --profile ai up -d --build --force-recreate --remove-orphans
