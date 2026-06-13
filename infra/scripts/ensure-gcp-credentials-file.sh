#!/usr/bin/env bash
# Ensure GOOGLE_CREDENTIALS_HOST_FILE points at a regular file (not a directory).
# Docker bind-mounts missing paths as directories, which breaks ai / ai-celery startup.

set -euo pipefail

ensure_gcp_credentials_file() {
  local cred="${GOOGLE_CREDENTIALS_HOST_FILE:-${HOME}/.config/gcloud/application_default_credentials.json}"
  if [[ -f "$cred" ]]; then
    export GOOGLE_CREDENTIALS_HOST_FILE="$cred"
    return 0
  fi

  local dummy="/tmp/lyftrr-docker-gcp-dummy.json"
  if [[ -d "$dummy" ]]; then
    echo "Removing directory at $dummy (Docker created this when the mount source was missing)." >&2
    rm -rf "$dummy"
  fi

  if [[ ! -f "$dummy" ]]; then
    cat >"$dummy" <<'EOF'
{"type":"service_account","project_id":"local-dev-placeholder","private_key_id":"local","private_key":"-----BEGIN PRIVATE KEY-----\nLOCAL_DEV_PLACEHOLDER_NOT_FOR_VERTEX\n-----END PRIVATE KEY-----\n","client_email":"local-dev@local-dev.iam.gserviceaccount.com","client_id":"0","auth_uri":"https://accounts.google.com/o/oauth2/auth","token_uri":"https://oauth2.googleapis.com/token"}
EOF
    chmod 600 "$dummy"
    echo "Created placeholder GCP credentials file at $dummy (set GOOGLE_CREDENTIALS_HOST_FILE to a real key for Vertex)." >&2
  fi

  export GOOGLE_CREDENTIALS_HOST_FILE="$dummy"
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  ensure_gcp_credentials_file
  echo "GOOGLE_CREDENTIALS_HOST_FILE=${GOOGLE_CREDENTIALS_HOST_FILE}"
fi
