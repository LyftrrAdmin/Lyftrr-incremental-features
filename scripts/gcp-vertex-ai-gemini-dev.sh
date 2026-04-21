#!/usr/bin/env bash
# Enables Vertex AI API on your GCP project so you can call Gemini on Vertex (e.g. gemini-2.5-flash).
# Unlike Cloud SQL, there is no separate “instance” to create — enable the API, pick a supported
# region, then use Application Default Credentials from your app (see printed env vars).
#
# Prerequisites: gcloud installed and authenticated (`gcloud auth login`), billing enabled.
#
# Usage:
#   export GCP_PROJECT_ID="your-project-id"
#   export GCP_REGION="us-central1"   # optional — must support Gemini 2.5 Flash in Vertex
#   ./scripts/gcp-vertex-ai-gemini-dev.sh
#
# Optional:
#   GRANT_VERTEX_IAM_TO_CLI_USER=true   # grants roles/aiplatform.user to your active gcloud account
#   Requires permission to change project IAM (Owner or roles/resourcemanager.projectIamAdmin).
#   If this fails, ask a project Owner / IAM admin to run the printed gcloud command.

set -euo pipefail

IAM_SELF_GRANT_FAILED=false

GEMINI_MODEL="${GEMINI_MODEL:-gemini-2.5-flash}"
REGION="${GCP_REGION:-us-central1}"

# Prefer gcloud on PATH; fall back to the standard user tarball install location.
if command -v gcloud >/dev/null 2>&1; then
  GCLOUD="$(command -v gcloud)"
elif [[ -x "${HOME}/google-cloud-sdk/bin/gcloud" ]]; then
  GCLOUD="${HOME}/google-cloud-sdk/bin/gcloud"
elif [[ -n "${CLOUDSDK_HOME:-}" && -x "${CLOUDSDK_HOME}/bin/gcloud" ]]; then
  GCLOUD="${CLOUDSDK_HOME}/bin/gcloud"
else
  echo "gcloud CLI not found."
  echo "  Install: https://cloud.google.com/sdk/docs/install"
  echo "  Or extract the Linux tarball so that ~/google-cloud-sdk/bin/gcloud exists, then open a new shell or: export PATH=\"\$HOME/google-cloud-sdk/bin:\$PATH\""
  exit 1
fi

if [[ -z "${GCP_PROJECT_ID:-}" ]]; then
  echo "Set GCP_PROJECT_ID to your Google Cloud project id."
  exit 1
fi

"${GCLOUD}" config set project "${GCP_PROJECT_ID}"

echo "Enabling Vertex AI API (aiplatform.googleapis.com)…"
"${GCLOUD}" services enable aiplatform.googleapis.com --project "${GCP_PROJECT_ID}"

if [[ "${GRANT_VERTEX_IAM_TO_CLI_USER:-}" == "true" ]]; then
  ACCOUNT="$("${GCLOUD}" config get-value account 2>/dev/null || true)"
  if [[ -z "${ACCOUNT}" || "${ACCOUNT}" == "(unset)" ]]; then
    echo "Could not read gcloud account; run \"${GCLOUD}\" auth login, or skip GRANT_VERTEX_IAM_TO_CLI_USER."
    exit 1
  fi
  echo "Granting roles/aiplatform.user to ${ACCOUNT}…"
  _iam_err="$(mktemp)"
  if "${GCLOUD}" projects add-iam-policy-binding "${GCP_PROJECT_ID}" \
    --member="user:${ACCOUNT}" \
    --role="roles/aiplatform.user" \
    --quiet 2>"${_iam_err}"
  then
    rm -f "${_iam_err}"
    echo "OK: roles/aiplatform.user granted to ${ACCOUNT}."
  else
    IAM_SELF_GRANT_FAILED=true
    if [[ "${VERBOSE:-}" == "true" ]]; then
      echo "--- gcloud stderr ---" >&2
      cat "${_iam_err}" >&2
      echo "--- end ---" >&2
    fi
    rm -f "${_iam_err}"
    echo ""
    echo "WARNING: Could not update project IAM (need Owner or Project IAM Admin: setIamPolicy on the project)."
    echo "This is normal if you are not an IAM admin. The Vertex AI API may still be enabled above."
    echo "Ask a project Owner to grant you Vertex access:"
    echo ""
    echo "  \"${GCLOUD}\" projects add-iam-policy-binding \"${GCP_PROJECT_ID}\" \\"
    echo "    --member=\"user:${ACCOUNT}\" \\"
    echo "    --role=\"roles/aiplatform.user\""
    echo ""
    echo "Or use the Cloud Console: IAM → Grant access → add ${ACCOUNT} → role \"Vertex AI User\"."
    echo ""
  fi
fi

echo ""
echo "=== Vertex AI (Gemini) ready ==="
if [[ "${IAM_SELF_GRANT_FAILED}" == "true" ]]; then
  echo "Note: Vertex AI API was enabled; IAM self-grant failed — use the Owner command above if calls are denied."
  echo ""
fi
echo "Model id (Vertex): ${GEMINI_MODEL}"
echo "Suggested region for apps/AI/.env: ${REGION}"
echo ""
echo "1) Application Default Credentials (required for google-genai / Vertex):"
echo "     \"${GCLOUD}\" auth application-default login"
echo ""
echo "2) apps/AI/.env (Lyftrr AI service):"
echo "     LLM_CHAT_PROVIDER=vertex"
echo "     GOOGLE_CLOUD_PROJECT=${GCP_PROJECT_ID}"
echo "     GOOGLE_CLOUD_LOCATION=${REGION}"
echo "     GEMINI_CHAT_MODEL=${GEMINI_MODEL}"
echo ""
echo "3) Confirm Gemini 2.5 Flash is offered in your region:"
echo "     https://cloud.google.com/vertex-ai/generative-ai/docs/models/gemini/2-5-flash"
echo ""
echo "Self-grant IAM: only if you have Owner / Project IAM Admin; else ask an admin (see WARNING block)."
echo "Service accounts: grant roles/aiplatform.user (or a broader role your org allows) for workloads."
