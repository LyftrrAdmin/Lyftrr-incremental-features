# Cloud Run Jobs: migrations run from CI before every deploy; the nightly
# cleanup is triggered by Cloud Scheduler (replaces the in-process timer).

resource "google_cloud_run_v2_job" "migrate" {
  name     = "lyftrr-migrate"
  location = var.region

  template {
    template {
      service_account = google_service_account.worker.email
      max_retries     = 0 # a failed migration must fail the deploy, not retry blindly

      vpc_access {
        network_interfaces {
          network    = google_compute_network.vpc.id
          subnetwork = google_compute_subnetwork.serverless.id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        image   = var.bootstrap_image
        command = ["node", "dist/migrate.js"]

        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets["lyftrr-database-url"].secret_id
              version = "latest"
            }
          }
        }
        env {
          name = "REDIS_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets["lyftrr-redis-url"].secret_id
              version = "latest"
            }
          }
        }
        # config.ts requires Clerk keys at load time; migration job gets them too.
        env {
          name = "CLERK_SECRET_KEY"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets["clerk-secret-key"].secret_id
              version = "latest"
            }
          }
        }
        env {
          name  = "CLERK_PUBLISHABLE_KEY"
          value = "pk_live_set_via_pipeline" # non-secret; real value set by deploy pipeline
        }
        # Owner bootstrap (db/bootstrap/ensure-owner-account.ts) — idempotent
        # and self-healing; a failure here is caught and logged, never fails
        # this job or the deploy (see db/bootstrap/index.ts).
        env {
          name  = "OWNER_EMAIL"
          value = "owner@lyftrr.com" # TODO: set the real prod owner email before applying
        }
        env {
          name = "OWNER_DEFAULT_PASSWORD"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets["owner-default-password"].secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }

  depends_on = [google_secret_manager_secret_version.database_url]
}

resource "google_cloud_run_v2_job" "ai_migrate" {
  name     = "lyftrr-ai-migrate"
  location = var.region

  template {
    template {
      service_account = google_service_account.ai.email
      max_retries     = 0

      vpc_access {
        network_interfaces {
          network    = google_compute_network.vpc.id
          subnetwork = google_compute_subnetwork.serverless.id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        image = var.bootstrap_image
        # Entrypoint runs the infra/sql migration loop then execs CMD; `true`
        # makes the job exit after migrations instead of starting uvicorn.
        command = ["/docker-entrypoint.sh"]
        args    = ["true"]

        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets["lyftrr-database-url"].secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }

  depends_on = [google_secret_manager_secret_version.database_url]
}

resource "google_cloud_run_v2_job" "cleanup" {
  name     = "lyftrr-plan-selections-cleanup"
  location = var.region

  template {
    template {
      service_account = google_service_account.worker.email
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
              secret  = google_secret_manager_secret.secrets["lyftrr-database-url"].secret_id
              version = "latest"
            }
          }
        }
        env {
          name = "REDIS_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets["lyftrr-redis-url"].secret_id
              version = "latest"
            }
          }
        }
        env {
          name = "CLERK_SECRET_KEY"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets["clerk-secret-key"].secret_id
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

  depends_on = [google_secret_manager_secret_version.database_url]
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
