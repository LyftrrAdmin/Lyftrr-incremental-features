#!/usr/bin/env bash
# Run on the VPS from the repository root after cloning `develop`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

git fetch origin develop
git checkout develop
git pull --ff-only origin develop

docker compose -f infra/docker-compose.yml --profile proxy up -d --build
