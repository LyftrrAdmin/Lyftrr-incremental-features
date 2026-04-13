#!/usr/bin/env bash
# Lyftrr dev defaults for scripts/gcp-cloud-sql-dev-pgvector.sh (no secrets in repo).
# Usage:
#   export ROOT_PASSWORD='your-postgres-root-password'
#   ./scripts/provision-cloud-sql-lyftrr-dev.sh

set -euo pipefail

export GCP_PROJECT_ID="${GCP_PROJECT_ID:-lyftrr-492808}"
export GCP_REGION="${GCP_REGION:-asia-south1}"
export DEV_IP="${DEV_IP:-88.222.241.77}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ -z "${ROOT_PASSWORD:-}" ]]; then
  echo "Set ROOT_PASSWORD for the Cloud SQL postgres user, then re-run."
  exit 1
fi

exec "$SCRIPT_DIR/gcp-cloud-sql-dev-pgvector.sh"
