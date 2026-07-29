# Cloud SQL: NEW production instance (dev instance untouched). Enterprise edition,
# zonal, private IP only — per tracker MIG-01 (corrected) and DAT-04 clean start.

resource "google_sql_database_instance" "prod" {
  name             = "lyftrr-prod-pg"
  database_version = "POSTGRES_16"
  region           = var.region

  # Guard against accidental `terraform destroy` taking prod data with it.
  deletion_protection = true

  settings {
    edition           = "ENTERPRISE"
    tier              = var.db_tier
    availability_type = "ZONAL" # lean posture; HA is a one-line change later
    disk_size         = var.db_disk_gb
    disk_type         = "PD_SSD"
    disk_autoresize   = true

    ip_configuration {
      ipv4_enabled    = false # private IP only
      private_network = google_compute_network.vpc.id
    }

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
      start_time                     = "21:00" # 02:30 IST, low traffic
      backup_retention_settings {
        retained_backups = 14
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

  depends_on = [google_service_networking_connection.psa]
}

resource "google_sql_database" "lyftrr" {
  name     = "lyftrr"
  instance = google_sql_database_instance.prod.name
}

# Non-superuser app role (DAT-05). Password is generated and stored ONLY in
# Secret Manager (lyftrr-database-url) — never in state-readable outputs.
resource "random_password" "db_app" {
  length  = 32
  special = false
}

resource "google_sql_user" "app" {
  name     = "lyftrr_app"
  instance = google_sql_database_instance.prod.name
  password = random_password.db_app.result
}

# Memorystore Redis: single Basic instance carries BullMQ + Celery + cache +
# rate limits. AUTH on, TLS off (backend redis parser does not handle TLS).
resource "google_redis_instance" "redis" {
  name           = "lyftrr-redis"
  tier           = "BASIC"
  memory_size_gb = var.redis_memory_gb
  region         = var.region

  authorized_network      = google_compute_network.vpc.id
  connect_mode            = "PRIVATE_SERVICE_ACCESS"
  auth_enabled            = true
  transit_encryption_mode = "DISABLED"
  redis_version           = "REDIS_7_0"

  depends_on = [google_service_networking_connection.psa]
}
