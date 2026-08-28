# Secret CONTAINERS only — values are added out-of-band once live credentials
# exist (see docs/prod-secrets-runbook.md):
#   gcloud secrets versions add <name> --data-file=-
# The database URL is the one exception: composed here from the generated
# password so it never has to transit a laptop.

locals {
  # secret name → which runtime service accounts may read it
  secrets = {
    "lyftrr-database-url"       = [google_service_account.api.email, google_service_account.worker.email, google_service_account.ai.email]
    "lyftrr-redis-url"          = [google_service_account.api.email, google_service_account.worker.email, google_service_account.ai.email]
    # worker SA: migrate/cleanup jobs run as worker and config.ts requires Clerk
    # keys at load time. frontend SA: Next.js server-side Clerk auth.
    "clerk-secret-key"          = [google_service_account.api.email, google_service_account.worker.email, google_service_account.frontend.email]
    "clerk-webhook-secret"      = [google_service_account.api.email]
    "razorpay-key-secret"       = [google_service_account.api.email, google_service_account.worker.email]
    "razorpay-webhook-secret"   = [google_service_account.api.email]
    "razorpayx-webhook-secret"  = [google_service_account.api.email]
    "hms-secret"                = [google_service_account.api.email]
    "hms-webhook-secret"        = [google_service_account.api.email]
    "linkedin-client-secret"    = [google_service_account.api.email]
    "ai-internal-api-key"       = [google_service_account.api.email, google_service_account.worker.email, google_service_account.ai.email]
    "bull-board-password"       = [google_service_account.api.email]
    # worker SA: clerk-email-delivery worker sends via Postmark from worker-main.
    "postmark-server-token"     = [google_service_account.api.email, google_service_account.worker.email]
    "langfuse-secret-key"       = [google_service_account.ai.email]
    # Owner bootstrap (db/bootstrap/ensure-owner-account.ts, runs in the
    # lyftrr-migrate job below) — worker SA only, no other service needs it.
    "owner-default-password"    = [google_service_account.worker.email]
    # Mobile push (sprint 6-7): mounted as FILES in api/worker, not env vars —
    # config.ts takes APNS_SIGNING_KEY_PATH / FCM_SERVICE_ACCOUNT_PATH.
    "lyftrr-fcm-sa"             = [google_service_account.api.email, google_service_account.worker.email]
    "lyftrr-apns-key"           = [google_service_account.api.email, google_service_account.worker.email]
  }
}

resource "google_secret_manager_secret" "secrets" {
  for_each  = local.secrets
  secret_id = each.key

  replication {
    auto {}
  }

  depends_on = [google_project_service.apis]
}

# Per-secret least-privilege access.
resource "google_secret_manager_secret_iam_member" "access" {
  for_each = merge([
    for name, members in local.secrets : {
      for m in members : "${name}/${m}" => { secret = name, member = m }
    }
  ]...)

  secret_id = google_secret_manager_secret.secrets[each.value.secret].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${each.value.member}"
}

# DATABASE_URL composed from Terraform-generated password + private IP.
resource "google_secret_manager_secret_version" "database_url" {
  secret = google_secret_manager_secret.secrets["lyftrr-database-url"].id
  secret_data = "postgresql://${google_sql_user.app.name}:${random_password.db_app.result}@${google_sql_database_instance.prod.private_ip_address}:5432/${google_sql_database.lyftrr.name}"
}

# REDIS_URL with AUTH string.
resource "google_secret_manager_secret_version" "redis_url" {
  secret      = google_secret_manager_secret.secrets["lyftrr-redis-url"].id
  secret_data = "redis://:${google_redis_instance.redis.auth_string}@${google_redis_instance.redis.host}:${google_redis_instance.redis.port}"
}
