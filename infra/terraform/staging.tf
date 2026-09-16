# ============================================================================
# STAGING ENVIRONMENT — shared-project design (see docs/Lyftrr-Staging-
# Environment-Proposal.pdf, approved option).
#
# Reuses prod's VPC, PSA, NAT, global LB and Artifact Registry (₹0 extra).
# Duplicates only the small compute + data layers at the smallest tiers:
#   - Cloud SQL  lyftrr-staging-pg   (shared-core, zonal, no backups)
#   - Redis      lyftrr-redis-staging (1GB BASIC)
#   - Cloud Run  lyftrr-*-staging ×5  (min 0 — staging sleeps by default)
#   - Jobs       lyftrr-migrate-staging / lyftrr-ai-migrate-staging
#   - Secrets    *-staging containers (test-tier vendor keys)
#
# Isolation: separate SQL instance, Redis, service accounts and secrets —
# a staging test can never touch prod data. Network + LB are shared.
#
# Wake/sleep (same discipline as prod night mode):
#   sleep: services --min-instances=0, SQL activation-policy NEVER,
#          terraform destroy -target redis_staging + redis_url_staging version
#   wake:  terraform apply (clears all of the above)
# ============================================================================

variable "staging_app_domain" {
  type    = string
  default = "staging.lyftrr.com"
}

variable "staging_api_domain" {
  type    = string
  default = "api-staging.lyftrr.com"
}

variable "staging_db_tier" {
  description = "Shared-core tier per the approved cost plan (~₹800-1,200/mo on-demand)"
  type        = string
  default     = "db-g1-small"
}

# --- Service accounts ---------------------------------------------------------

resource "google_service_account" "api_staging" {
  account_id   = "sa-lyftrr-api-stg"
  display_name = "Lyftrr API staging (Cloud Run)"
}

resource "google_service_account" "worker_staging" {
  account_id   = "sa-lyftrr-worker-stg"
  display_name = "Lyftrr worker staging (Cloud Run)"
}

resource "google_service_account" "frontend_staging" {
  account_id   = "sa-lyftrr-frontend-stg"
  display_name = "Lyftrr frontend staging (Cloud Run)"
}

resource "google_service_account" "ai_staging" {
  account_id   = "sa-lyftrr-ai-stg"
  display_name = "Lyftrr AI + Celery staging (Cloud Run)"
}

resource "google_project_iam_member" "vertex_users_staging" {
  for_each = {
    api    = google_service_account.api_staging.email
    worker = google_service_account.worker_staging.email
    ai     = google_service_account.ai_staging.email
  }
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = "serviceAccount:${each.value}"
}

# Deployer (same WIF identity as prod) may attach staging runtime SAs.
resource "google_service_account_iam_member" "deployer_actas_staging" {
  for_each = {
    api      = google_service_account.api_staging.name
    worker   = google_service_account.worker_staging.name
    frontend = google_service_account.frontend_staging.name
    ai       = google_service_account.ai_staging.name
  }
  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

# --- Data stores ---------------------------------------------------------------

resource "google_sql_database_instance" "staging" {
  name             = "lyftrr-staging-pg"
  database_version = "POSTGRES_16"
  region           = var.region

  # Staging holds no business data worth protecting; allow clean teardown.
  deletion_protection = false

  settings {
    edition           = "ENTERPRISE"
    tier              = var.staging_db_tier
    availability_type = "ZONAL"
    disk_size         = 10
    disk_type         = "PD_SSD"
    disk_autoresize   = false

    # Sleep is staging's NORMAL state (7-Sep decision): wake only for test
    # windows, via gcloud (`--activation-policy=ALWAYS`), and sleep it after.
    # Declaring NEVER here means routine applies don't silently wake (and
    # bill) the instance; the transient ALWAYS during a test window is
    # acceptable drift the next apply puts back to sleep.
    activation_policy = "NEVER"

    ip_configuration {
      ipv4_enabled    = false
      private_network = google_compute_network.vpc.id
    }

    # No backups/PITR on staging — data is disposable, saves cost.
    backup_configuration {
      enabled = false
    }

    maintenance_window {
      day  = 7
      hour = 21
    }

    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "off"
    }
  }

  depends_on = [google_service_networking_connection.psa]
}

resource "google_sql_database" "lyftrr_staging" {
  name     = "lyftrr"
  instance = google_sql_database_instance.staging.name
}

resource "random_password" "db_app_staging" {
  length  = 32
  special = false
}

resource "google_sql_user" "app_staging" {
  name     = "lyftrr_app"
  instance = google_sql_database_instance.staging.name
  password = random_password.db_app_staging.result
}

resource "google_redis_instance" "redis_staging" {
  name           = "lyftrr-redis-staging"
  tier           = "BASIC"
  memory_size_gb = 1
  region         = var.region

  authorized_network      = google_compute_network.vpc.id
  connect_mode            = "PRIVATE_SERVICE_ACCESS"
  auth_enabled            = true
  transit_encryption_mode = "DISABLED"
  redis_version           = "REDIS_7_0"

  depends_on = [google_service_networking_connection.psa]
}

# --- Secrets --------------------------------------------------------------------

locals {
  # secret name → which staging runtime SAs may read it (mirrors prod map)
  staging_secrets = {
    "lyftrr-database-url-staging"      = [google_service_account.api_staging.email, google_service_account.worker_staging.email, google_service_account.ai_staging.email]
    "lyftrr-redis-url-staging"         = [google_service_account.api_staging.email, google_service_account.worker_staging.email, google_service_account.ai_staging.email]
    "clerk-secret-key-staging"         = [google_service_account.api_staging.email, google_service_account.worker_staging.email, google_service_account.frontend_staging.email]
    "clerk-webhook-secret-staging"     = [google_service_account.api_staging.email]
    "razorpay-key-secret-staging"      = [google_service_account.api_staging.email, google_service_account.worker_staging.email]
    "razorpay-webhook-secret-staging"  = [google_service_account.api_staging.email]
    "razorpayx-webhook-secret-staging" = [google_service_account.api_staging.email]
    "hms-secret-staging"               = [google_service_account.api_staging.email]
    "hms-webhook-secret-staging"       = [google_service_account.api_staging.email]
    "linkedin-client-secret-staging"   = [google_service_account.api_staging.email]
    "ai-internal-api-key-staging"      = [google_service_account.api_staging.email, google_service_account.worker_staging.email, google_service_account.ai_staging.email]
    "bull-board-password-staging"      = [google_service_account.api_staging.email]
    # NO postmark secret on staging (backend-team decision, 26-Aug): Postmark
    # free tier is tiny — leaving POSTMARK_SERVER_TOKEN unset makes the email
    # provider report unconfigured and email sends are skipped in staging.
    "langfuse-secret-key-staging"      = [google_service_account.ai_staging.email]
  }
  # Composed by Terraform below; everything else starts as a placeholder version
  # (Cloud Run refuses revisions on EMPTY secrets — prod gotcha from 05-Aug).
  staging_composed = ["lyftrr-database-url-staging", "lyftrr-redis-url-staging"]
}

resource "google_secret_manager_secret" "staging" {
  for_each  = local.staging_secrets
  secret_id = each.key

  replication {
    auto {}
  }

  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_iam_member" "staging_access" {
  for_each = merge([
    for name, members in local.staging_secrets : {
      for m in members : "${name}/${m}" => { secret = name, member = m }
    }
  ]...)

  secret_id = google_secret_manager_secret.staging[each.value.secret].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${each.value.member}"
}

resource "google_secret_manager_secret_version" "database_url_staging" {
  secret      = google_secret_manager_secret.staging["lyftrr-database-url-staging"].id
  secret_data = "postgresql://${google_sql_user.app_staging.name}:${random_password.db_app_staging.result}@${google_sql_database_instance.staging.private_ip_address}:5432/${google_sql_database.lyftrr_staging.name}"
}

resource "google_secret_manager_secret_version" "redis_url_staging" {
  secret      = google_secret_manager_secret.staging["lyftrr-redis-url-staging"].id
  secret_data = "redis://:${google_redis_instance.redis_staging.auth_string}@${google_redis_instance.redis_staging.host}:${google_redis_instance.redis_staging.port}"
}

# Placeholder first versions so services can boot; real test-tier values are
# added out-of-band (`gcloud secrets versions add`) and never touch state.
resource "google_secret_manager_secret_version" "staging_placeholder" {
  for_each = { for k, v in local.staging_secrets : k => v if !contains(local.staging_composed, k) }

  secret      = google_secret_manager_secret.staging[each.key].id
  secret_data = "PLACEHOLDER-set-real-test-tier-value"

  lifecycle {
    ignore_changes = [secret_data]
  }
}

# --- Cloud Run services (min 0 — staging sleeps by default) ---------------------

locals {
  staging_secret_env = {
    DATABASE_URL = "lyftrr-database-url-staging"
    REDIS_URL    = "lyftrr-redis-url-staging"
  }
}

resource "google_cloud_run_v2_service" "api_staging" {
  name     = "lyftrr-api-staging"
  location = var.region
  deletion_protection = false
  ingress  = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account = google_service_account.api_staging.email
    timeout         = "3600s" # SSE parity with prod

    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }

    vpc_access {
      network_interfaces {
        network    = local.vpc_egress.network
        subnetwork = local.vpc_egress.subnetwork
      }
      egress = "ALL_TRAFFIC"
    }

    containers {
      image = var.bootstrap_image

      resources {
        limits = { cpu = "1", memory = "1Gi" }
      }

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
        value = "https://${var.staging_app_domain}"
      }

      dynamic "env" {
        for_each = local.staging_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.staging[env.value].secret_id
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

  depends_on = [google_secret_manager_secret_version.database_url_staging, google_secret_manager_secret_version.redis_url_staging]
}

resource "google_cloud_run_v2_service" "worker_staging" {
  name     = "lyftrr-worker-staging"
  location = var.region
  deletion_protection = false
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account = google_service_account.worker_staging.email

    scaling {
      min_instance_count = 0 # wake bumps to 1 for test windows
      max_instance_count = 1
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
        limits   = { cpu = "1", memory = "512Mi" }
        cpu_idle = false
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      dynamic "env" {
        for_each = local.staging_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.staging[env.value].secret_id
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

  depends_on = [google_secret_manager_secret_version.database_url_staging, google_secret_manager_secret_version.redis_url_staging]
}

resource "google_cloud_run_v2_service" "frontend_staging" {
  name     = "lyftrr-frontend-staging"
  location = var.region
  deletion_protection = false
  ingress  = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account = google_service_account.frontend_staging.email

    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }

    containers {
      image = var.bootstrap_image
      resources {
        limits = { cpu = "1", memory = "512Mi" }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }
}

resource "google_cloud_run_v2_service" "ai_staging" {
  name     = "lyftrr-ai-staging"
  location = var.region
  deletion_protection = false
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account = google_service_account.ai_staging.email
    timeout         = "300s"

    scaling {
      min_instance_count = 0
      max_instance_count = 2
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
        value = "1"
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        # The global endpoint, not a region: Gemini 3.8 Flash is served only
        # from it (404 on asia-south1 / us-central1). Embeddings use the same
        # location and text-embedding-004 is available on global too.
        name  = "GOOGLE_CLOUD_LOCATION"
        value = "global"
      }
      env {
        # Prod lesson (24-Aug): the provider factory silently falls back to a
        # MOCK when this is unset. Never let staging repeat that.
        name  = "LLM_CHAT_PROVIDER"
        value = "vertex"
      }
      env {
        name  = "GEMINI_CHAT_MODEL"
        value = "gemini-3.8-flash"
      }
      env {
        # Used only after the primary exhausts its 429 retry budget.
        name  = "GEMINI_FALLBACK_CHAT_MODEL"
        value = "gemini-3.5-flash"
      }
      dynamic "env" {
        for_each = local.staging_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.staging[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      env {
        name = "LYFTRR_INTERNAL_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.staging["ai-internal-api-key-staging"].secret_id
            version = "latest"
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }

  depends_on = [google_secret_manager_secret_version.database_url_staging, google_secret_manager_secret_version.redis_url_staging]
}

resource "google_cloud_run_v2_service" "ai_celery_staging" {
  name     = "lyftrr-ai-celery-staging"
  location = var.region
  deletion_protection = false
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account = google_service_account.ai_staging.email

    scaling {
      min_instance_count = 0 # wake bumps to 1 for test windows
      max_instance_count = 1
    }

    vpc_access {
      network_interfaces {
        network    = local.vpc_egress.network
        subnetwork = local.vpc_egress.subnetwork
      }
      egress = "PRIVATE_RANGES_ONLY"
    }

    containers {
      image   = var.bootstrap_image
      command = ["sh", "-c", "python -m http.server $${PORT:-8080} & exec celery -A app.celery_app worker --loglevel=info --concurrency=2"]

      resources {
        limits   = { cpu = "1", memory = "1Gi" }
        cpu_idle = false
      }

      env {
        name  = "SKIP_DB_MIGRATIONS"
        value = "1"
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        # Keep in lockstep with lyftrr-ai-staging: the Celery worker makes the
        # same Vertex calls. "global" because Gemini 3.8 Flash is served only
        # from the global endpoint.
        name  = "GOOGLE_CLOUD_LOCATION"
        value = "global"
      }
      env {
        name  = "LLM_CHAT_PROVIDER"
        value = "vertex"
      }
      env {
        name  = "GEMINI_CHAT_MODEL"
        value = "gemini-3.8-flash"
      }
      env {
        name  = "GEMINI_FALLBACK_CHAT_MODEL"
        value = "gemini-3.5-flash"
      }
      dynamic "env" {
        for_each = local.staging_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.staging[env.value].secret_id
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

  depends_on = [google_secret_manager_secret_version.database_url_staging, google_secret_manager_secret_version.redis_url_staging]
}

# --- Migration jobs -------------------------------------------------------------

resource "google_cloud_run_v2_job" "migrate_staging" {
  name     = "lyftrr-migrate-staging"
  location = var.region
  deletion_protection = false

  template {
    template {
      service_account = google_service_account.worker_staging.email
      max_retries     = 0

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
              secret  = google_secret_manager_secret.staging["lyftrr-database-url-staging"].secret_id
              version = "latest"
            }
          }
        }
        env {
          name = "REDIS_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.staging["lyftrr-redis-url-staging"].secret_id
              version = "latest"
            }
          }
        }
        env {
          name = "CLERK_SECRET_KEY"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.staging["clerk-secret-key-staging"].secret_id
              version = "latest"
            }
          }
        }
        env {
          name  = "CLERK_PUBLISHABLE_KEY"
          value = "pk_test_set_via_pipeline"
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }

  depends_on = [google_secret_manager_secret_version.database_url_staging, google_secret_manager_secret_version.redis_url_staging]
}

resource "google_cloud_run_v2_job" "ai_migrate_staging" {
  name     = "lyftrr-ai-migrate-staging"
  location = var.region
  deletion_protection = false

  template {
    template {
      service_account = google_service_account.ai_staging.email
      max_retries     = 0

      vpc_access {
        network_interfaces {
          network    = google_compute_network.vpc.id
          subnetwork = google_compute_subnetwork.serverless.id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        image   = var.bootstrap_image
        command = ["/docker-entrypoint.sh"]
        args    = ["true"]

        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.staging["lyftrr-database-url-staging"].secret_id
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

  depends_on = [google_secret_manager_secret_version.database_url_staging, google_secret_manager_secret_version.redis_url_staging]
}

# No staging cleanup job / scheduler — the nightly cleanup only matters with
# real users; staging data is disposable.

# --- Load balancer attachment (shared LB, separate cert) -------------------------
# The prod cert is NOT touched: staging gets its own managed cert, and the HTTPS
# proxy carries both (SNI picks the right one). A provisioning staging cert can
# never affect prod TLS this way.

resource "google_compute_region_network_endpoint_group" "frontend_staging" {
  name                  = "lyftrr-neg-frontend-staging"
  region                = var.region
  network_endpoint_type = "SERVERLESS"
  cloud_run {
    service = google_cloud_run_v2_service.frontend_staging.name
  }
}

resource "google_compute_region_network_endpoint_group" "api_staging" {
  name                  = "lyftrr-neg-api-staging"
  region                = var.region
  network_endpoint_type = "SERVERLESS"
  cloud_run {
    service = google_cloud_run_v2_service.api_staging.name
  }
}

resource "google_compute_backend_service" "frontend_staging" {
  name                  = "lyftrr-be-frontend-staging"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  protocol              = "HTTPS"
  security_policy       = google_compute_security_policy.cloudflare_only.id
  backend {
    group = google_compute_region_network_endpoint_group.frontend_staging.id
  }
}

resource "google_compute_backend_service" "api_staging" {
  name                  = "lyftrr-be-api-staging"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  protocol              = "HTTPS"
  security_policy       = google_compute_security_policy.cloudflare_only.id
  backend {
    group = google_compute_region_network_endpoint_group.api_staging.id
  }
}

resource "google_compute_managed_ssl_certificate" "staging" {
  name = "lyftrr-cert-staging"
  managed {
    domains = [var.staging_app_domain, var.staging_api_domain]
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Public invocation for LB-fronted staging services (app-level auth = Clerk).
resource "google_cloud_run_v2_service_iam_member" "frontend_staging_public" {
  name     = google_cloud_run_v2_service.frontend_staging.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service_iam_member" "api_staging_public" {
  name     = google_cloud_run_v2_service.api_staging.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# Same platform-auth carve-out as prod lyftrr-ai (18-Aug lesson): ingress stays
# internal-only; the backend authenticates with the app-level internal key.
resource "google_cloud_run_v2_service_iam_member" "ai_staging_internal_invoker" {
  name     = google_cloud_run_v2_service.ai_staging.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}
