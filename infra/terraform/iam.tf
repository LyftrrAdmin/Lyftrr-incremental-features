# Shared IAM: the deployer (GitHub Actions via WIF) and the scheduler SA, plus
# prod-only bucket/signing grants for the API runtime SA. Runtime service
# accounts themselves live in modules/environment (module.prod / module.staging).
# No cloudsql.client roles needed — DB access is private-IP TCP + password.

resource "google_service_account" "deployer" {
  account_id   = "sa-lyftrr-deployer"
  display_name = "GitHub Actions deployer (WIF, no keys)"
}

resource "google_service_account" "scheduler" {
  account_id   = "sa-lyftrr-scheduler"
  display_name = "Cloud Scheduler job invoker"
}

# --- Prod runtime grants outside the module (prod-only buckets) ---------------

# Uploads bucket — API only (avatar/profile uploads)
resource "google_storage_bucket_iam_member" "api_uploads" {
  bucket = google_storage_bucket.uploads.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${module.prod.sa_emails.api}"
}

# Private attachments bucket (support-ticket evidence etc.) — served via signed URLs.
resource "google_storage_bucket_iam_member" "api_private_bucket" {
  bucket = google_storage_bucket.private.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${module.prod.sa_emails.api}"
}

# Signed-URL generation under ADC (no key file) needs the SA to sign as itself
# via the IAM Credentials signBlob API.
resource "google_service_account_iam_member" "api_self_token_creator" {
  service_account_id = module.prod.sa_names.api
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${module.prod.sa_emails.api}"
}

# --- Staging runtime grants (staging buckets) --------------------------------
resource "google_storage_bucket_iam_member" "api_uploads_staging" {
  bucket = google_storage_bucket.uploads_staging.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${module.staging.sa_emails.api}"
}

resource "google_storage_bucket_iam_member" "api_private_bucket_staging" {
  bucket = google_storage_bucket.private_staging.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${module.staging.sa_emails.api}"
}

resource "google_service_account_iam_member" "api_self_token_creator_staging" {
  service_account_id = module.staging.sa_names.api
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${module.staging.sa_emails.api}"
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

# (Deployer "actAs" on the runtime SAs is granted inside each environment module.)

# --- Workload Identity Federation (GitHub OIDC → deployer SA) -----------------

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github-pool"
  display_name              = "GitHub Actions"

  # Deleted pools are soft-deleted for 30 days and their id cannot be reused —
  # losing this breaks every CI deploy. Tripwire.
  lifecycle {
    prevent_destroy = true
  }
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
