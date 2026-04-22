#!/usr/bin/env bash
# Lyftrr dev defaults for scripts/gcp-vertex-ai-gemini-dev.sh (no secrets in repo).
#
# Usage:
#   ./scripts/provision-vertex-ai-lyftrr-dev.sh
#
# Override project or region:
#   export GCP_PROJECT_ID=my-other-project
#   export GCP_REGION=us-central1
#   ./scripts/provision-vertex-ai-lyftrr-dev.sh

set -euo pipefail

export GCP_PROJECT_ID="${GCP_PROJECT_ID:-lyftrr-492808}"
export GCP_REGION="${GCP_REGION:-us-central1}"
export GEMINI_MODEL="${GEMINI_MODEL:-gemini-2.5-flash}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

exec "$SCRIPT_DIR/gcp-vertex-ai-gemini-dev.sh"
