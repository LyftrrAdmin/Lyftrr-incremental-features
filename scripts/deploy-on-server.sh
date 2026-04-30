#!/usr/bin/env bash
# Run on the VPS from the repository root after cloning `develop`.
# Starts backend, frontend, Caddy (proxy), and FastAPI AI — not the compose Postgres service.
# Configure apps/AI/.env DATABASE_URL to your hosted Postgres (compose Postgres uses profile ai-db).
# GCP mount: set GOOGLE_CREDENTIALS_HOST_FILE in infra/.env (must be a real JSON file on this host).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

FRONTEND_ENV="${ROOT}/apps/frontend/.env"
if [[ ! -f "$FRONTEND_ENV" ]]; then
  echo "Missing ${FRONTEND_ENV} (NEXT_PUBLIC_* for Next build + Clerk publishable key)." >&2
  exit 1
fi

INFRA_ENV="${ROOT}/infra/.env"
COMPOSE_ENV_ARGS=(--env-file "$FRONTEND_ENV")
if [[ -f "$INFRA_ENV" ]]; then
  COMPOSE_ENV_ARGS+=(--env-file "$INFRA_ENV")
fi

# Resolve the same host path compose uses for Vertex/GCP credentials (ai + ai-celery bind mounts).
set -a
# shellcheck disable=SC1091
source "$FRONTEND_ENV"
[[ -f "$INFRA_ENV" ]] && source "$INFRA_ENV"
set +a
GCP_CRED_HOST="${GOOGLE_CREDENTIALS_HOST_FILE:-${HOME}/.config/gcloud/application_default_credentials.json}"
if [[ ! -f "$GCP_CRED_HOST" ]]; then
  if [[ -d "$GCP_CRED_HOST" ]]; then
    echo "GCP credentials path is a directory (Docker created this when the file was missing). Remove it and point GOOGLE_CREDENTIALS_HOST_FILE at a real service-account JSON:" >&2
    echo "  rm -rf $(printf %q "$GCP_CRED_HOST")" >&2
  else
    echo "Missing GCP credentials file for profile ai (Vertex RAG). Expected a regular file at:" >&2
    echo "  ${GCP_CRED_HOST}" >&2
  fi
  echo "Set GOOGLE_CREDENTIALS_HOST_FILE in ${INFRA_ENV} (see infra/.env.example)." >&2
  exit 1
fi

git fetch origin develop
git checkout develop
git pull --ff-only origin develop

# --env-file: frontend (NEXT_PUBLIC_* build args) + infra (GOOGLE_CREDENTIALS_HOST_FILE, CADDYFILE, …).
# Without infra/.env, compose defaulted HOME/.config/gcloud/... — if absent, Docker mounts a directory → Errno 21.
# --force-recreate: new containers every deploy (pick up image + env changes reliably)
docker compose -f infra/docker-compose.yml "${COMPOSE_ENV_ARGS[@]}" --profile web --profile proxy --profile ai up -d --build --force-recreate --remove-orphans
