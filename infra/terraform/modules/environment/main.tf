# modules/environment — one complete Lyftrr runtime environment.
#
# Resource blocks are the former root/staging blocks moved here verbatim; only
# names, tiers and flags are parameterised (see variables.tf). Every
# `lifecycle.ignore_changes` is preserved exactly: Cloud Run image / env /
# scaling are deploy-owned and must never surface as drift.

locals {
  sa = {
    api      = google_service_account.api
    worker   = google_service_account.worker
    frontend = google_service_account.frontend
    ai       = google_service_account.ai
  }
  sa_email = { for k, v in local.sa : k => v.email }

  db_url_secret_name    = "lyftrr-database-url${var.secret_suffix}"
  redis_url_secret_name = "lyftrr-redis-url${var.secret_suffix}"
  clerk_secret_name     = "clerk-secret-key${var.secret_suffix}"
  ai_key_secret_name    = "ai-internal-api-key${var.secret_suffix}"
  composed              = [local.db_url_secret_name, local.redis_url_secret_name]

  # secret name → reader SA emails (resolved from the SA keys in var.secrets)
  secrets_by_email = { for name, keys in var.secrets : name => [for k in keys : local.sa_email[k]] }

  secret_env = {
    DATABASE_URL = local.db_url_secret_name
    REDIS_URL    = local.redis_url_secret_name
  }

  vpc_egress = {
    network    = var.network_id
    subnetwork = var.subnetwork_id
  }
}

# --- Service accounts (least privilege) --------------------------------------

resource "google_service_account" "api" {
  account_id   = "sa-lyftrr-api${var.sa_suffix}"
  display_name = var.sa_display_names.api
}

resource "google_service_account" "worker" {
  account_id   = "sa-lyftrr-worker${var.sa_suffix}"
  display_name = var.sa_display_names.worker
}

resource "google_service_account" "frontend" {
  account_id   = "sa-lyftrr-frontend${var.sa_suffix}"
  display_name = var.sa_display_names.frontend
}

resource "google_service_account" "ai" {
  account_id   = "sa-lyftrr-ai${var.sa_suffix}"
  display_name = var.sa_display_names.ai
}

# Vertex AI (Gemini + embeddings) — api (resume parser), worker, ai
resource "google_project_iam_member" "vertex_users" {
  for_each = {
    api    = local.sa_email.api
    worker = local.sa_email.worker
    ai     = local.sa_email.ai
  }
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = "serviceAccount:${each.value}"
}

# Deployer (GitHub Actions via WIF) may attach these runtime SAs to what it deploys.
resource "google_service_account_iam_member" "deployer_actas" {
  for_each = {
    api      = google_service_account.api.name
    worker   = google_service_account.worker.name
    frontend = google_service_account.frontend.name
    ai       = google_service_account.ai.name
  }
  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${var.deployer_sa_email}"
}

# --- Data stores ---------------------------------------------------------------

resource "google_sql_database_instance" "this" {
  name             = var.db_instance_name
  database_version = "POSTGRES_16"
  region           = var.region

  deletion_protection = var.db_deletion_protection

  settings {
    edition           = "ENTERPRISE"
    tier              = var.db_tier
    availability_type = "ZONAL"
    disk_size         = var.db_disk_gb
    disk_type         = "PD_SSD"
    disk_autoresize   = var.db_disk_autoresize
    activation_policy = var.db_activation_policy

    ip_configuration {
      ipv4_enabled    = false
      private_network = var.network_id
    }

    backup_configuration {
      enabled                        = var.db_backups_enabled
      point_in_time_recovery_enabled = var.db_backups_enabled ? true : null
      start_time                     = var.db_backups_enabled ? "21:00" : null # 02:30 IST, low traffic
      dynamic "backup_retention_settings" {
        for_each = var.db_backups_enabled ? [1] : []
        content {
          retained_backups = 14
        }
      }
    }

    maintenance_window {
      day  = 7 # Sunday
      hour = 21
    }

    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "off"
    }
  }
}

resource "google_sql_database" "this" {
  name     = "lyftrr"
  instance = google_sql_database_instance.this.name
}

# Non-superuser app role. Password lives ONLY in the composed DATABASE_URL secret.
resource "random_password" "db_app" {
  length  = 32
  special = false
}

resource "google_sql_user" "app" {
  name     = "lyftrr_app"
  instance = google_sql_database_instance.this.name
  password = random_password.db_app.result
}

# Memorystore Redis: BullMQ + Celery + cache + rate limits. AUTH on, TLS off.
resource "google_redis_instance" "this" {
  name           = var.redis_name
  tier           = "BASIC"
  memory_size_gb = var.redis_memory_gb
  region         = var.region

  authorized_network      = var.network_id
  connect_mode            = "PRIVATE_SERVICE_ACCESS"
  auth_enabled            = true
  transit_encryption_mode = "DISABLED"
  redis_version           = "REDIS_7_0"
}

# --- Secrets -------------------------------------------------------------------

resource "google_secret_manager_secret" "this" {
  for_each  = var.secrets
  secret_id = each.key

  replication {
    auto {}
  }
}

# Per-secret least-privilege access.
resource "google_secret_manager_secret_iam_member" "this" {
  for_each = merge([
    for name, members in local.secrets_by_email : {
      for m in members : "${name}/${m}" => { secret = name, member = m }
    }
  ]...)

  secret_id = google_secret_manager_secret.this[each.value.secret].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${each.value.member}"
}

# DATABASE_URL composed from the generated password + private IP.
resource "google_secret_manager_secret_version" "database_url" {
  secret      = google_secret_manager_secret.this[local.db_url_secret_name].id
  secret_data = "postgresql://${google_sql_user.app.name}:${random_password.db_app.result}@${google_sql_database_instance.this.private_ip_address}:5432/${google_sql_database.this.name}"
}

# REDIS_URL with AUTH string.
resource "google_secret_manager_secret_version" "redis_url" {
  secret      = google_secret_manager_secret.this[local.redis_url_secret_name].id
  secret_data = "redis://:${google_redis_instance.this.auth_string}@${google_redis_instance.this.host}:${google_redis_instance.this.port}"
}

# Placeholder first versions so services can boot (Cloud Run refuses revisions
# on EMPTY secrets); real values are added out-of-band and never touch state.
resource "google_secret_manager_secret_version" "placeholder" {
  for_each = var.create_placeholder_versions ? { for k, v in var.secrets : k => v if !contains(local.composed, k) } : {}

  secret      = google_secret_manager_secret.this[each.key].id
  secret_data = "PLACEHOLDER-set-real-test-tier-value"

  lifecycle {
    ignore_changes = [secret_data]
  }
}

# --- Cloud Run services --------------------------------------------------------
# Terraform owns service CONFIG; CI owns the IMAGE and runtime ENV.

resource "google_cloud_run_v2_service" "api" {
  name                = "lyftrr-api${var.name_suffix}"
  location            = var.region
  deletion_protection = var.service_deletion_protection
  # Reachable only through the load balancer (stable IP for webhooks).
  ingress = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account = google_service_account.api.email
    # SSE streams: raise from the 300s default.
    timeout = "3600s"

    scaling {
      min_instance_count = var.min_instances.api
      max_instance_count = var.max_instances.api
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
      # Express `trust proxy` hop count (Cloudflare + GCP LB = 2).
      env {
        name  = "TRUST_PROXY_HOPS"
        value = var.trust_proxy_hops
      }
      # Target-role readiness (questionnaire target level) and the trajectory job
      # deadline — same on the worker. Deadline: how long a trajectory-path job may
      # run before the backend aborts its AI fetch (DRIFT-061 — the Gemini fallback
      # branch can take 60–90 s+). Env is deploy-owned: change the live value with
      # `gcloud run services update … --update-env-vars=TRAJECTORY_JOB_DEADLINE_MS=…`
      # and keep var.backend_trajectory_job_deadline_ms in step.
      env {
        name  = "TARGET_ROLE_READINESS_ENABLED"
        value = tostring(var.backend_target_role_readiness_enabled)
      }
      env {
        name  = "TRAJECTORY_JOB_DEADLINE_MS"
        value = tostring(var.backend_trajectory_job_deadline_ms)
      }

      dynamic "env" {
        for_each = local.secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      # Additional secret-backed env recorded per environment (e.g. Zoho Books, MSG91).
      dynamic "env" {
        for_each = var.api_extra_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      # Additional plain env recorded per environment (never credentials).
      dynamic "env" {
        for_each = var.api_extra_env
        content {
          name  = env.key
          value = env.value
        }
      }
      # Remaining secret env (Clerk/Razorpay/100ms/…) is attached out-of-band
      # with gcloud so key rotation never needs a terraform run.
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }

  depends_on = [google_secret_manager_secret_version.database_url, google_secret_manager_secret_version.redis_url]
}

resource "google_cloud_run_v2_service" "worker" {
  name                = "lyftrr-worker${var.name_suffix}"
  location            = var.region
  deletion_protection = var.service_deletion_protection
  ingress             = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account = google_service_account.worker.email

    scaling {
      min_instance_count = var.min_instances.worker
      max_instance_count = var.max_instances.worker # 1 — BullMQ concurrency lives inside the process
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
        # CPU always allocated — BullMQ polls Redis with no inbound requests.
        cpu_idle = false
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "TARGET_ROLE_READINESS_ENABLED"
        value = tostring(var.backend_target_role_readiness_enabled)
      }
      # Same deadline as the api (DRIFT-061); see the api block for the rationale.
      env {
        name  = "TRAJECTORY_JOB_DEADLINE_MS"
        value = tostring(var.backend_trajectory_job_deadline_ms)
      }
      dynamic "env" {
        for_each = local.secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      # Postmark token for the clerk-email-delivery worker (prod only).
      dynamic "env" {
        for_each = var.worker_postmark_secret == null ? {} : { POSTMARK_SERVER_TOKEN = var.worker_postmark_secret }
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      env {
        name  = "POSTMARK_FROM_EMAIL"
        value = var.postmark_from_email
      }
      # Additional secret-backed / plain env recorded per environment (e.g. MSG91).
      dynamic "env" {
        for_each = var.worker_extra_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      dynamic "env" {
        for_each = var.worker_extra_env
        content {
          name  = env.key
          value = env.value
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }

  depends_on = [google_secret_manager_secret_version.database_url, google_secret_manager_secret_version.redis_url]
}

resource "google_cloud_run_v2_service" "frontend" {
  name                = "lyftrr-frontend${var.name_suffix}"
  location            = var.region
  deletion_protection = var.service_deletion_protection
  ingress             = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account = google_service_account.frontend.email

    scaling {
      min_instance_count = var.min_instances.frontend
      max_instance_count = var.max_instances.frontend
    }

    containers {
      image = var.bootstrap_image
      resources {
        limits = { cpu = "1", memory = "512Mi" }
      }
      # NEXT_PUBLIC_* are baked at build time by CI — no runtime env needed here.
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }
}

resource "google_cloud_run_v2_service" "ai" {
  name                = "lyftrr-ai${var.name_suffix}"
  location            = var.region
  deletion_protection = var.service_deletion_protection
  ingress             = "INGRESS_TRAFFIC_INTERNAL_ONLY" # never public

  template {
    service_account = google_service_account.ai.email
    timeout         = "300s"

    scaling {
      min_instance_count = var.min_instances.ai # scale-to-zero; backend tolerates cold starts
      max_instance_count = var.max_instances.ai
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
        value = "1" # migrations run in the ai-migrate job
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        name  = "GOOGLE_CLOUD_LOCATION"
        value = var.ai_vertex_location
      }
      env {
        # The provider factory silently falls back to a MOCK when this is unset (24-Aug lesson).
        name  = "LLM_CHAT_PROVIDER"
        value = "vertex"
      }
      env {
        name  = "GEMINI_CHAT_MODEL"
        value = var.ai_chat_model
      }
      env {
        # Used only after the primary exhausts its 429 retry budget.
        name  = "GEMINI_FALLBACK_CHAT_MODEL"
        value = var.ai_fallback_chat_model
      }
      # Feature flags — declared on the AI Settings class; identical on ai_celery.
      env {
        name  = "TRAJECTORY_ACTION_AUTHORING_ENABLED"
        value = tostring(var.ai_action_authoring_enabled)
      }
      env {
        name  = "ROLE_SYNTHESIS_ENABLED"
        value = tostring(var.ai_role_synthesis_enabled)
      }
      env {
        name  = "ROLE_SYNTHESIS_TARGET_ENABLED"
        value = tostring(var.ai_role_synthesis_target_enabled)
      }
      env {
        name  = "ROLE_SYNTHESIS_TIMEOUT_SECONDS"
        value = tostring(var.ai_role_synthesis_timeout_seconds)
      }
      dynamic "env" {
        for_each = local.secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      # Additional secret-backed env recorded per environment (Exa, Langfuse, ...) - same on ai + celery.
      dynamic "env" {
        for_each = var.ai_extra_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      # Additional plain env recorded per environment (never credentials) - same on ai + celery.
      dynamic "env" {
        for_each = var.ai_extra_env
        content {
          name  = env.key
          value = env.value
        }
      }
      env {
        name = "LYFTRR_INTERNAL_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.this[local.ai_key_secret_name].secret_id
            version = "latest"
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }

  depends_on = [google_secret_manager_secret_version.database_url, google_secret_manager_secret_version.redis_url]
}

resource "google_cloud_run_v2_service" "ai_celery" {
  name                = "lyftrr-ai-celery${var.name_suffix}"
  location            = var.region
  deletion_protection = var.service_deletion_protection
  ingress             = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account = google_service_account.ai.email

    scaling {
      min_instance_count = var.min_instances.ai_celery
      max_instance_count = var.max_instances.ai_celery # 1 — never scale ai-celery above 1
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
        # Keep in lockstep with the ai service: the Celery worker makes the same Vertex calls.
        name  = "GOOGLE_CLOUD_LOCATION"
        value = var.ai_vertex_location
      }
      env {
        name  = "LLM_CHAT_PROVIDER"
        value = "vertex"
      }
      env {
        name  = "GEMINI_CHAT_MODEL"
        value = var.ai_chat_model
      }
      env {
        name  = "GEMINI_FALLBACK_CHAT_MODEL"
        value = var.ai_fallback_chat_model
      }
      # Same feature flags as the ai service (the worker runs the same pipeline).
      env {
        name  = "TRAJECTORY_ACTION_AUTHORING_ENABLED"
        value = tostring(var.ai_action_authoring_enabled)
      }
      env {
        name  = "ROLE_SYNTHESIS_ENABLED"
        value = tostring(var.ai_role_synthesis_enabled)
      }
      env {
        name  = "ROLE_SYNTHESIS_TARGET_ENABLED"
        value = tostring(var.ai_role_synthesis_target_enabled)
      }
      env {
        name  = "ROLE_SYNTHESIS_TIMEOUT_SECONDS"
        value = tostring(var.ai_role_synthesis_timeout_seconds)
      }
      dynamic "env" {
        for_each = local.secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      # Additional secret-backed env recorded per environment (Exa, Langfuse, ...) - same on ai + celery.
      dynamic "env" {
        for_each = var.ai_extra_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
      # Additional plain env recorded per environment (never credentials) - same on ai + celery.
      dynamic "env" {
        for_each = var.ai_extra_env
        content {
          name  = env.key
          value = env.value
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, template[0].containers[0].env, client, client_version, scaling]
  }

  depends_on = [google_secret_manager_secret_version.database_url, google_secret_manager_secret_version.redis_url]
}

# --- Migration jobs (run from CI before every deploy) --------------------------

resource "google_cloud_run_v2_job" "migrate" {
  name                = "lyftrr-migrate${var.name_suffix}"
  location            = var.region
  deletion_protection = var.job_deletion_protection

  template {
    template {
      service_account = google_service_account.worker.email
      max_retries     = 0 # a failed migration must fail the deploy, not retry blindly

      vpc_access {
        network_interfaces {
          network    = var.network_id
          subnetwork = var.subnetwork_id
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
              secret  = google_secret_manager_secret.this[local.db_url_secret_name].secret_id
              version = "latest"
            }
          }
        }
        env {
          name = "REDIS_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[local.redis_url_secret_name].secret_id
              version = "latest"
            }
          }
        }
        # config.ts requires Clerk keys at load time; the migration job gets them too.
        env {
          name = "CLERK_SECRET_KEY"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[local.clerk_secret_name].secret_id
              version = "latest"
            }
          }
        }
        env {
          name  = "CLERK_PUBLISHABLE_KEY"
          value = var.clerk_publishable_key_placeholder
        }
        # Owner bootstrap (db/bootstrap/ensure-owner-account.ts) — prod only;
        # idempotent and never fails the job.
        dynamic "env" {
          for_each = var.owner_bootstrap_enabled ? [1] : []
          content {
            name  = "OWNER_EMAIL"
            value = var.owner_email
          }
        }
        dynamic "env" {
          for_each = var.owner_bootstrap_enabled ? [1] : []
          content {
            name = "OWNER_DEFAULT_PASSWORD"
            value_source {
              secret_key_ref {
                secret  = google_secret_manager_secret.this["owner-default-password"].secret_id
                version = "latest"
              }
            }
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }

  depends_on = [google_secret_manager_secret_version.database_url, google_secret_manager_secret_version.redis_url]
}

resource "google_cloud_run_v2_job" "ai_migrate" {
  name                = "lyftrr-ai-migrate${var.name_suffix}"
  location            = var.region
  deletion_protection = var.job_deletion_protection

  template {
    template {
      service_account = google_service_account.ai.email
      max_retries     = 0

      vpc_access {
        network_interfaces {
          network    = var.network_id
          subnetwork = var.subnetwork_id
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
              secret  = google_secret_manager_secret.this[local.db_url_secret_name].secret_id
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

  depends_on = [google_secret_manager_secret_version.database_url, google_secret_manager_secret_version.redis_url]
}

# --- Load-balancer attachment (the LB itself is shared and lives in the root) ---

resource "google_compute_region_network_endpoint_group" "frontend" {
  name                  = "lyftrr-neg-frontend${var.name_suffix}"
  region                = var.region
  network_endpoint_type = "SERVERLESS"
  cloud_run {
    service = google_cloud_run_v2_service.frontend.name
  }
}

resource "google_compute_region_network_endpoint_group" "api" {
  name                  = "lyftrr-neg-api${var.name_suffix}"
  region                = var.region
  network_endpoint_type = "SERVERLESS"
  cloud_run {
    service = google_cloud_run_v2_service.api.name
  }
}

resource "google_compute_backend_service" "frontend" {
  name                  = "lyftrr-be-frontend${var.name_suffix}"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  protocol              = "HTTPS"
  security_policy       = var.security_policy_id
  backend {
    group = google_compute_region_network_endpoint_group.frontend.id
  }
}

resource "google_compute_backend_service" "api" {
  name                  = "lyftrr-be-api${var.name_suffix}"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  protocol              = "HTTPS"
  security_policy       = var.security_policy_id
  # No timeout_sec: not supported with serverless NEGs — SSE lifetime is the
  # Cloud Run service timeout (3600s).
  backend {
    group = google_compute_region_network_endpoint_group.api.id
  }
}

# Managed certs provision only after DNS points at the LB. Immutable + attached
# to the shared proxy, so a domain change creates the new cert first.
resource "google_compute_managed_ssl_certificate" "this" {
  name = var.cert_name
  managed {
    domains = [var.app_domain, var.api_domain]
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Public (unauthenticated) invocation for the two LB-fronted services — app-level
# auth is Clerk JWTs.
resource "google_cloud_run_v2_service_iam_member" "frontend_public" {
  name     = google_cloud_run_v2_service.frontend.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service_iam_member" "api_public" {
  name     = google_cloud_run_v2_service.api.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# The AI service keeps ingress=internal but must allow unauthenticated
# INVOCATION: the backend's AI client sends only the app-level internal key
# (18-Aug lesson).
resource "google_cloud_run_v2_service_iam_member" "ai_internal_invoker" {
  name     = google_cloud_run_v2_service.ai.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# --- Ops tool: Redis cache purge by key pattern ----------------------------------
# Memorystore has a private IP, so nothing outside the VPC can run redis-cli.
# This job runs INSIDE the VPC with the environment's own AI image (redis-py is
# a Celery dependency) and REDIS_URL. Safe by construction:
#   * default execution = COUNT ONLY for the known prefixes (nothing deleted)
#   * deletion needs PURGE_CONFIRM=yes AND explicit patterns
#   * refuses anything not under "lyftrr:", any bare wildcard, and the protected
#     prefixes lyftrr:bars:* (questionnaire anchors) / lyftrr:ragjob:* (job state)
# Run:  gcloud run jobs execute lyftrr-redis-purge${var.name_suffix} --region ${var.region} --wait \
#         --args="lyftrr:deriv:*,lyftrr:actions:*" --update-env-vars=PURGE_CONFIRM=yes
resource "google_cloud_run_v2_job" "redis_purge" {
  name                = "lyftrr-redis-purge${var.name_suffix}"
  location            = var.region
  deletion_protection = false

  template {
    template {
      service_account = google_service_account.ai.email
      max_retries     = 0
      timeout         = "600s"

      vpc_access {
        network_interfaces {
          network    = var.network_id
          subnetwork = var.subnetwork_id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        # Taken from the AI service at creation. Any AI image carries the redis client,
        # so later releases are not re-synced (image is ignored below, like the migrate jobs).
        image   = google_cloud_run_v2_service.ai.template[0].containers[0].image
        command = ["python", "-c", local.redis_purge_script]
        args    = [] # patterns; empty = count the known prefixes and exit

        env {
          name = "REDIS_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.this[local.redis_url_secret_name].secret_id
              version = "latest"
            }
          }
        }
        env {
          name  = "PURGE_CONFIRM"
          value = "no"
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }

  depends_on = [google_secret_manager_secret_version.redis_url]
}

locals {
  redis_purge_script = <<-PY
    import os, sys, redis
    DENY = ("lyftrr:bars:", "lyftrr:ragjob:")
    KNOWN = ["lyftrr:deriv:*", "lyftrr:actions:*", "lyftrr:bars:*", "lyftrr:ragjob:*"]
    r = redis.from_url(os.environ["REDIS_URL"], socket_timeout=10)
    confirm = os.environ.get("PURGE_CONFIRM", "no").lower() == "yes"
    patterns = [p for a in sys.argv[1:] for p in a.split(",") if p.strip()]
    if not patterns:
        print("count-only: no patterns given; total keys =", r.dbsize())
        for p in KNOWN:
            print("  %-20s %d" % (p, sum(1 for _ in r.scan_iter(match=p, count=1000))))
        sys.exit(0)
    for p in patterns:
        if not p.startswith("lyftrr:") or p in ("lyftrr:*", "*") or any(p.startswith(d) for d in DENY):
            print("REFUSED pattern:", p, "(must be under lyftrr:, not a bare wildcard, not bars/ragjob)")
            sys.exit(2)
    for p in patterns:
        keys = list(r.scan_iter(match=p, count=1000))
        print("%-20s before=%d" % (p, len(keys)))
        if confirm and keys:
            for i in range(0, len(keys), 500):
                r.delete(*keys[i:i + 500])
            print("%-20s after =%d" % (p, sum(1 for _ in r.scan_iter(match=p, count=1000))))
        elif not confirm:
            print("%-20s dry-run (set PURGE_CONFIRM=yes to delete)" % p)
    print("total keys now =", r.dbsize())
  PY
}
