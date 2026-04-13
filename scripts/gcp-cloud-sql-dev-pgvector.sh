#!/usr/bin/env bash
# Provisions a small Cloud SQL for PostgreSQL instance (db-f1-micro), opens port 5432
# to your dev machine IP, creates DB `lyftrr`, and prints next steps for pgvector.
#
# Prerequisites: gcloud installed and authenticated (`gcloud auth login`), billing enabled.
# Usage:
#   export GCP_PROJECT_ID="your-project-id"
#   export GCP_REGION="europe-west1"   # optional
#   export ROOT_PASSWORD='choose-a-strong-password'
#   ./scripts/gcp-cloud-sql-dev-pgvector.sh
#
# Optional overrides:
#   INSTANCE_NAME=lyftrr-dev-pg DEV_IP=88.222.241.77

set -euo pipefail

INSTANCE_NAME="${INSTANCE_NAME:-lyftrr-dev-pg}"
REGION="${GCP_REGION:-europe-west1}"
DEV_IP="${DEV_IP:-88.222.241.77}"
DB_NAME="${DB_NAME:-lyftrr}"

if ! command -v gcloud >/dev/null 2>&1; then
  echo "gcloud CLI not found. Install: https://cloud.google.com/sdk/docs/install"
  exit 1
fi

if [[ -z "${GCP_PROJECT_ID:-}" ]]; then
  echo "Set GCP_PROJECT_ID to your Google Cloud project id."
  exit 1
fi

if [[ -z "${ROOT_PASSWORD:-}" ]]; then
  echo "Set ROOT_PASSWORD for the postgres user (or export and re-run)."
  exit 1
fi

gcloud config set project "${GCP_PROJECT_ID}"

gcloud services enable sqladmin.googleapis.com --project "${GCP_PROJECT_ID}"

if gcloud sql instances describe "${INSTANCE_NAME}" --project "${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  echo "Instance ${INSTANCE_NAME} already exists; patching networking and protection settings."
  gcloud sql instances patch "${INSTANCE_NAME}" \
    --project "${GCP_PROJECT_ID}" \
    --assign-ip \
    --no-deletion-protection \
    --authorized-networks="${DEV_IP}/32" \
    --quiet
else
  echo "Creating instance ${INSTANCE_NAME} (Enterprise edition, db-f1-micro, Postgres 16)…"
  gcloud sql instances create "${INSTANCE_NAME}" \
    --project "${GCP_PROJECT_ID}" \
    --edition=enterprise \
    --database-version=POSTGRES_16 \
    --tier=db-f1-micro \
    --region="${REGION}" \
    --availability-type=zonal \
    --storage-type=SSD \
    --storage-size=10GB \
    --storage-auto-increase \
    --root-password="${ROOT_PASSWORD}" \
    --assign-ip \
    --no-deletion-protection \
    --authorized-networks="${DEV_IP}/32" \
    --quiet
fi

if ! gcloud sql databases describe "${DB_NAME}" --instance="${INSTANCE_NAME}" --project "${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud sql databases create "${DB_NAME}" --instance="${INSTANCE_NAME}" --project "${GCP_PROJECT_ID}"
fi

CONN_IP="$(gcloud sql instances describe "${INSTANCE_NAME}" --project "${GCP_PROJECT_ID}" --format='value(ipAddresses[0].ipAddress)')"

echo ""
echo "=== Cloud SQL ready ==="
echo "Public IP: ${CONN_IP}"
echo ""
echo "1) Enable pgvector (once), from repo root:"
echo "   gcloud sql connect ${INSTANCE_NAME} --user=postgres --database=${DB_NAME} --project=${GCP_PROJECT_ID} < infra/sql/bootstrap-pgvector.sql"
echo ""
echo "2) apps/backend/.env (password is not printed — use your ROOT_PASSWORD; URL-encode # @ : / ? ! etc. in the password):"
echo "   DATABASE_URL=postgresql://postgres:<URL_ENCODED_PASSWORD>@${CONN_IP}:5432/${DB_NAME}"
echo "   DATABASE_SSL_REJECT_UNAUTHORIZED=false"
echo ""
echo "GCP defaults new instances to enterprise-plus; this script uses --edition=enterprise so db-f1-micro is valid."
echo "Public IPv4: --assign-ip. Deletion protection: off (--no-deletion-protection, same as console 'Instance deletion prevention is disabled')."
echo "pgvector: run bootstrap SQL (infra/sql/bootstrap-pgvector.sql); there is no cloudsql.enable_pgvector DB flag."
echo "Authorize only trusted IPs; rotate ROOT_PASSWORD if it was logged here."
