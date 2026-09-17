# Prod-only scheduled work. The migration jobs (lyftrr-migrate, lyftrr-ai-migrate)
# live in modules/environment; the nightly cleanup only matters with real users,
# so it stays a production root resource (staging data is disposable).

resource "google_cloud_run_v2_job" "cleanup" {
  name     = "lyftrr-plan-selections-cleanup"
  location = var.region

  template {
    template {
      service_account = module.prod.sa_emails.worker
      max_retries     = 1

      vpc_access {
        network_interfaces {
          network    = google_compute_network.vpc.id
          subnetwork = google_compute_subnetwork.serverless.id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        image   = var.bootstrap_image
        command = ["node", "dist/jobs/plan-selections-cleanup.js"]

        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = module.prod.secret_ids["lyftrr-database-url"]
              version = "latest"
            }
          }
        }
        env {
          name = "REDIS_URL"
          value_source {
            secret_key_ref {
              secret  = module.prod.secret_ids["lyftrr-redis-url"]
              version = "latest"
            }
          }
        }
        env {
          name = "CLERK_SECRET_KEY"
          value_source {
            secret_key_ref {
              secret  = module.prod.secret_ids["clerk-secret-key"]
              version = "latest"
            }
          }
        }
        env {
          name  = "CLERK_PUBLISHABLE_KEY"
          value = "pk_live_set_via_pipeline"
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }
}

# Scheduler may execute the cleanup job.
resource "google_cloud_run_v2_job_iam_member" "scheduler_runs_cleanup" {
  name     = google_cloud_run_v2_job.cleanup.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.scheduler.email}"
}

# Nightly 02:00 UTC — replaces schedulePlanSelectionsCleanup() (SCHEDULE_CLEANUP_ON_BOOT=false in prod).
resource "google_cloud_scheduler_job" "cleanup_nightly" {
  name      = "lyftrr-plan-selections-cleanup-nightly"
  region    = var.region
  schedule  = "0 2 * * *"
  time_zone = "Etc/UTC"

  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/projects/${var.project_id}/locations/${var.region}/jobs/${google_cloud_run_v2_job.cleanup.name}:run"

    oauth_token {
      service_account_email = google_service_account.scheduler.email
    }
  }

  depends_on = [google_project_service.apis]
}
