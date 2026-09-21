terraform {
  required_version = ">= 1.7"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # State bucket must exist before `terraform init` — create once, manually:
  #   gcloud storage buckets create gs://lyftrr-terraform-state \
  #     --project=lyftrr-492808 --location=asia-south1 --uniform-bucket-level-access
  backend "gcs" {
    bucket = "lyftrr-terraform-state"
    prefix = "prod"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# APIs the stack depends on. disable_on_destroy=false so a destroy never
# turns off APIs shared with the existing dev resources in this project.
resource "google_project_service" "apis" {
  for_each = toset([
    "run.googleapis.com",
    "sqladmin.googleapis.com",
    "redis.googleapis.com",
    "compute.googleapis.com",
    "servicenetworking.googleapis.com",
    "artifactregistry.googleapis.com",
    "secretmanager.googleapis.com",
    "cloudscheduler.googleapis.com",
    "iamcredentials.googleapis.com",
    "aiplatform.googleapis.com",
    "monitoring.googleapis.com",
    "logging.googleapis.com",
    # Enabled in the console and imported 21-Sep-2026: Cloud Build (manual image
    # builds), budget alerts, and the RevenueCat / Google Play integration.
    "cloudbuild.googleapis.com",
    "billingbudgets.googleapis.com",
    "pubsub.googleapis.com",
    "androidpublisher.googleapis.com",
    "playdeveloperreporting.googleapis.com",
  ])
  service            = each.value
  disable_on_destroy = false
}

# Private Docker registry for the three app images (frontend/backend/ai).
resource "google_artifact_registry_repository" "lyftrr" {
  repository_id = "lyftrr"
  location      = var.region
  format        = "DOCKER"
  description   = "Lyftrr production images (pushed by GitHub Actions via WIF)"
  depends_on    = [google_project_service.apis]

  # Holds every deployed image for prod and staging. Tripwire.
  lifecycle {
    prevent_destroy = true
  }
}
