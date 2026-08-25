# Per-service service accounts (least privilege) + keyless GitHub deploys (WIF).
# No cloudsql.client roles needed — DB access is private-IP TCP + password.

resource "google_service_account" "api" {
  account_id   = "sa-lyftrr-api"
  display_name = "Lyftrr API (Cloud Run)"
}

resource "google_service_account" "worker" {
  account_id   = "sa-lyftrr-worker"
  display_name = "Lyftrr BullMQ worker (Cloud Run)"
}

resource "google_service_account" "frontend" {
  account_id   = "sa-lyftrr-frontend"
  display_name = "Lyftrr frontend (Cloud Run)"
}

resource "google_service_account" "ai" {
  account_id   = "sa-lyftrr-ai"
  display_name = "Lyftrr AI service + Celery (Cloud Run)"
}

resource "google_service_account" "deployer" {
  account_id   = "sa-lyftrr-deployer"
  display_name = "GitHub Actions deployer (WIF, no keys)"
}

resource "google_service_account" "scheduler" {
  account_id   = "sa-lyftrr-scheduler"
  display_name = "Cloud Scheduler job invoker"
}

# --- Runtime roles -----------------------------------------------------------

# Vertex AI (Gemini + embeddings) — api (resume parser), worker, ai
resource "google_project_iam_member" "vertex_users" {
  for_each = {
    api    = google_service_account.api.email
    worker = google_service_account.worker.email
    ai     = google_service_account.ai.email
  }
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = "serviceAccount:${each.value}"
}

# Uploads bucket — API only (avatar/profile uploads)
resource "google_storage_bucket_iam_member" "api_uploads" {
  bucket = google_storage_bucket.uploads.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.api.email}"
}

# Private attachments bucket (support-ticket evidence etc.) — served via signed URLs.
resource "google_storage_bucket_iam_member" "api_private_bucket" {
  bucket = google_storage_bucket.private.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.api.email}"
}

# Signed-URL generation under ADC (no key file) needs the SA to sign as itself
# via the IAM Credentials signBlob API.
resource "google_service_account_iam_member" "api_self_token_creator" {
  service_account_id = google_service_account.api.name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${google_service_account.api.email}"
}

# --- Deployer (GitHub Actions) ----------------------------------------------

resource "google_project_iam_member" "deployer_run" {
  project = var.project_id
  role    = "roles/run.admin"
  member  = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_project_iam_member" "deployer_ar" {
  project = var.project_id
  role    = "roles/artifactregistry.writer"
  member  = "serviceAccount:${google_service_account.deployer.email}"
}

# Deployer may attach the runtime SAs to services it deploys.
resource "google_service_account_iam_member" "deployer_actas" {
  for_each = {
    api      = google_service_account.api.name
    worker   = google_service_account.worker.name
    frontend = google_service_account.frontend.name
    ai       = google_service_account.ai.name
  }
  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

# --- Workload Identity Federation (GitHub OIDC → deployer SA) -----------------

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github-pool"
  display_name              = "GitHub Actions"
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-oidc"
  display_name                       = "GitHub OIDC"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
  }

  # Only this repository can mint tokens.
  attribute_condition = "attribute.repository == \"${var.github_repo}\""
}

resource "google_service_account_iam_member" "wif_deployer" {
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repo}"
}
