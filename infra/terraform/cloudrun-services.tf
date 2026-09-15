# Five Cloud Run services. Terraform owns service CONFIG; CI owns the IMAGE
# (every service has lifecycle.ignore_changes on the container image so
# `gcloud run deploy` revisions never show up as drift).
# First apply uses var.bootstrap_image until CI pushes real builds.

locals {
  vpc_egress = {
    network    = google_compute_network.vpc.id
    subnetwork = google_compute_subnetwork.serverless.id
  }
  common_secret_env = {
    DATABASE_URL = "lyftrr-database-url"
    REDIS_URL    = "lyftrr-redis-url"
  }
  # DRIFT-074: worker's SA already had secretmanager.secretAccessor on this
  # secret (secrets.tf's "postmark-server-token" entry, comment: "worker SA:
  # clerk-email-delivery worker sends via Postmark from worker-main") but the
  # container env var to actually mount it was never added — every
  # transactional email the worker sends (booking confirmations, receipts,
  # cancellations, etc.) has been silently failing with
  # `email_provider_not_configured` since at least 2026-09-04. api already has
  # this live (added out-of-band, matching the ignore_changes note below), so
  # this only needs adding to worker.
  worker_secret_env = {
    POSTMARK_SERVER_TOKEN = "postmark-server-token"
  }
}

# --- lyftrr-api (public via LB) ----------------------------------------------
resource "google_cloud_run_v2_service" "api" {
  name     = "lyftrr-api"
  location = var.region
  # Reachable only through the load balancer (stable IP for webhooks).
  ingress = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account = google_service_account.api.email
    # SSE streams: raise from the 300s default (frontend keeps streams â‰¤10 min idle).
    timeout = "3600s"

    scaling {
      min_instance_count = 1
      max_instance_count = 5
    }

    vpc_access {
      network_interfaces {
        network    = local.vpc_egress.network
        subnetwork = local.vpc_egress.subnetwork
      }
      # all-traffic so calls to the internal-only AI *.run.app URL ride the VPC.
      egress = "ALL_TRAFFIC"
    }

    containers {
      image = var.bootstrap_image

      resources {
        limits = { cpu = "1", memory = "1Gi" }
      }

      # Cloud-Run readiness gates: this service serves HTTP only.
      env {
        name  = "WORKERS_ENABLED"
        value = "false"
      }
      env {
        name  = "RUN_MIGRATIONS_ON_BOOT"
        value = "false"
      }
      env {
        name  = "SCHEDULE_CLEANUP_ON_BOOT"
        value = "false"
      }
      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "FRONTEND_URL"
        value = "https://${var.app_domain}"
      }
      # Express `trust proxy` hop count for deriving req.ip from
      # X-Forwarded-For (config.ts default is 1). Prod's real path has 2
      # external hops in front of this service (Cloudflare + the GCP load
      # balancer) — confirmed live 2026-08-28. This env block has
      # ignore_changes below, so this value doesn't overwrite what's
      # actually running; it exists so a full service recreate doesn't lose
      # it. If it's ever changed live via gcloud/console, update this too so
      # the two stay in sync for that scenario.
      env {
        name  = "TRUST_PROXY_HOPS"
        value = "2"
      }

      dynamic "env" {
        for_each = local.common_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      # Remaining secret env (Clerk/Razorpay/100ms/â€¦) is attached by the deploy
      # pipeline via --set-secrets so key rotation never needs a terraform run.
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }

  depends_on = [google_secret_manager_secret_version.database_url]
}

# --- lyftrr-worker (internal, always-on, instance-billed) ---------------------
resource "google_cloud_run_v2_service" "worker" {
  name     = "lyftrr-worker"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account = google_service_account.worker.email

    scaling {
      min_instance_count = 1
      max_instance_count = 1 # BullMQ concurrency lives inside the process
    }

    vpc_access {
      network_interfaces {
        network    = local.vpc_egress.network
        subnetwork = local.vpc_egress.subnetwork
      }
      egress = "ALL_TRAFFIC"
    }

    containers {
      image   = var.bootstrap_image
      command = ["node", "dist/worker-main.js"]

      resources {
        limits = { cpu = "1", memory = "512Mi" }
        # CPU always allocated â€” BullMQ polls Redis with no inbound requests.
        cpu_idle = false
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      dynamic "env" {
        for_each = local.common_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      dynamic "env" {
        for_each = local.worker_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      env {
        name  = "POSTMARK_FROM_EMAIL"
        value = "notifications@lyftrr.com"
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }

  depends_on = [google_secret_manager_secret_version.database_url]
}

# --- lyftrr-frontend (public via LB) ------------------------------------------
resource "google_cloud_run_v2_service" "frontend" {
  name     = "lyftrr-frontend"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account = google_service_account.frontend.email

    scaling {
      min_instance_count = 1
      max_instance_count = 3
    }

    containers {
      image = var.bootstrap_image
      resources {
        limits = { cpu = "1", memory = "512Mi" }
      }
      # NEXT_PUBLIC_* are baked at build time by CI â€” no runtime env needed here.
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }
}

# --- lyftrr-ai (internal only) -------------------------------------------------
resource "google_cloud_run_v2_service" "ai" {
  name     = "lyftrr-ai"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY" # never public (INF-10)

  template {
    service_account = google_service_account.ai.email
    timeout         = "300s"

    scaling {
      min_instance_count = 0 # scale-to-zero; backend tolerates cold starts
      max_instance_count = 3
    }

    vpc_access {
      network_interfaces {
        network    = local.vpc_egress.network
        subnetwork = local.vpc_egress.subnetwork
      }
      egress = "PRIVATE_RANGES_ONLY"
    }

    containers {
      image = var.bootstrap_image

      ports {
        container_port = 8000
      }

      resources {
        limits = { cpu = "1", memory = "2Gi" }
      }

      env {
        name  = "SKIP_DB_MIGRATIONS"
        value = "1" # migrations run in the lyftrr-ai-migrate job
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        name  = "GOOGLE_CLOUD_LOCATION"
        # Vertex AI region — asia-south1 approved by client (Santosh, 2026-08-07):
        # co-located with infra, lower latency, India data residency. Env is
        # deploy-owned (lifecycle ignores it); this documents the intended value.
        value = var.region
      }
      dynamic "env" {
        for_each = local.common_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      env {
        name = "LYFTRR_INTERNAL_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.secrets["ai-internal-api-key"].secret_id
            version = "latest"
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }

  depends_on = [google_secret_manager_secret_version.database_url]
}

# --- lyftrr-ai-celery (internal, always-on, instance-billed) --------------------
resource "google_cloud_run_v2_service" "ai_celery" {
  name     = "lyftrr-ai-celery"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account = google_service_account.ai.email

    scaling {
      min_instance_count = 1
      max_instance_count = 1 # compose docs: never scale ai-celery above 1
    }

    vpc_access {
      network_interfaces {
        network    = local.vpc_egress.network
        subnetwork = local.vpc_egress.subnetwork
      }
      egress = "PRIVATE_RANGES_ONLY"
    }

    containers {
      image = var.bootstrap_image
      # Celery has no HTTP listener; Cloud Run requires one, so a stdlib
      # http.server rides along on $PORT purely as a liveness responder.
      command = ["sh", "-c", "python -m http.server $${PORT:-8080} & exec celery -A app.celery_app worker --loglevel=info --concurrency=2"]

      resources {
        limits = { cpu = "1", memory = "1Gi" }
        cpu_idle = false
      }

      env {
        name  = "SKIP_DB_MIGRATIONS"
        value = "1"
      }
      dynamic "env" {
        for_each = local.common_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }

  depends_on = [google_secret_manager_secret_version.database_url]
}
