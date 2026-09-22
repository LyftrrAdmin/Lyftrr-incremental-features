# Prod GCS buckets (clean start — dev buckets stay untouched).

# Public uploads (avatars/profile pictures) — objects served directly by URL,
# so allUsers gets read on objects; writes stay locked to the API SA (iam.tf).
resource "google_storage_bucket" "uploads" {
  name                        = var.uploads_bucket
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = false
}

resource "google_storage_bucket_iam_member" "uploads_public_read" {
  bucket = google_storage_bucket.uploads.name
  role   = "roles/storage.objectViewer"
  member = "allUsers"
}

# Private attachments (support-ticket evidence etc.) — never public; the API
# serves objects via short-lived signed URLs (needs signBlob, see iam.tf).
resource "google_storage_bucket" "private" {
  name                        = var.private_bucket
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
}

# --- Staging buckets (same shape as prod; disposable data) ------------------
resource "google_storage_bucket" "uploads_staging" {
  name                        = var.staging_uploads_bucket
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = true
}

resource "google_storage_bucket_iam_member" "uploads_staging_public_read" {
  bucket = google_storage_bucket.uploads_staging.name
  role   = "roles/storage.objectViewer"
  member = "allUsers"
}

resource "google_storage_bucket" "private_staging" {
  name                        = var.staging_private_bucket
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = true
}
