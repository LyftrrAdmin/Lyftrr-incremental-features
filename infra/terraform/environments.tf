# Runtime environments — one `environment` module instance each.
#
# Shared platform pieces (network, PSA, NAT, Artifact Registry, WIF/deployer,
# Cloud Armor, the load balancer, monitoring) stay in the root and are passed
# in by id. See docs/terraform-modularization-plan.md.

module "staging" {
  source = "./modules/environment"

  project_id = var.project_id
  region     = var.region

  name_suffix   = "-staging"
  sa_suffix     = "-stg"
  secret_suffix = "-staging"
  sa_display_names = {
    api      = "Lyftrr API staging (Cloud Run)"
    worker   = "Lyftrr worker staging (Cloud Run)"
    frontend = "Lyftrr frontend staging (Cloud Run)"
    ai       = "Lyftrr AI + Celery staging (Cloud Run)"
  }

  network_id         = google_compute_network.vpc.id
  subnetwork_id      = google_compute_subnetwork.serverless.id
  deployer_sa_email  = google_service_account.deployer.email
  security_policy_id = google_compute_security_policy.cloudflare_only.id

  app_domain      = var.staging_app_domain
  api_domain      = var.staging_api_domain
  cert_name       = "lyftrr-cert-staging"
  bootstrap_image = var.bootstrap_image

  # Smallest tiers; disposable data; declared asleep (wake with gcloud for a test window).
  db_instance_name       = "lyftrr-staging-pg"
  db_tier                = var.staging_db_tier
  db_disk_gb             = 10
  db_disk_autoresize     = false
  db_deletion_protection = false
  db_backups_enabled     = false
  db_activation_policy   = "NEVER"

  redis_name      = "lyftrr-redis-staging"
  redis_memory_gb = 1

  # NO postmark secret on staging (26-Aug decision): the email provider reports
  # unconfigured and sends are skipped, preserving the Postmark free tier for prod.
  secrets = {
    "lyftrr-database-url-staging"      = ["api", "worker", "ai"]
    "lyftrr-redis-url-staging"         = ["api", "worker", "ai"]
    "clerk-secret-key-staging"         = ["api", "worker", "frontend"]
    "clerk-webhook-secret-staging"     = ["api"]
    "razorpay-key-secret-staging"      = ["api", "worker"]
    "razorpay-webhook-secret-staging"  = ["api"]
    "razorpayx-webhook-secret-staging" = ["api"]
    "hms-secret-staging"               = ["api"]
    "hms-webhook-secret-staging"       = ["api"]
    "linkedin-client-secret-staging"   = ["api"]
    "ai-internal-api-key-staging"      = ["api", "worker", "ai"]
    "bull-board-password-staging"      = ["api"]
    "langfuse-secret-key-staging"      = ["ai"]
  }
  create_placeholder_versions = true

  service_deletion_protection = false
  job_deletion_protection     = false
  min_instances = {
    api       = 0
    worker    = 0
    frontend  = 0
    ai        = 0
    ai_celery = 0
  }
  max_instances = {
    api       = 2
    worker    = 1
    frontend  = 2
    ai        = 2
    ai_celery = 1
  }

  clerk_publishable_key_placeholder = "pk_test_set_via_pipeline"
  owner_bootstrap_enabled           = false

  depends_on = [google_service_networking_connection.psa, google_project_service.apis]
}

module "prod" {
  source = "./modules/environment"

  project_id = var.project_id
  region     = var.region

  name_suffix   = ""
  sa_suffix     = ""
  secret_suffix = ""
  sa_display_names = {
    api      = "Lyftrr API (Cloud Run)"
    worker   = "Lyftrr BullMQ worker (Cloud Run)"
    frontend = "Lyftrr frontend (Cloud Run)"
    ai       = "Lyftrr AI service + Celery (Cloud Run)"
  }

  network_id         = google_compute_network.vpc.id
  subnetwork_id      = google_compute_subnetwork.serverless.id
  deployer_sa_email  = google_service_account.deployer.email
  security_policy_id = google_compute_security_policy.cloudflare_only.id

  app_domain      = var.app_domain
  api_domain      = var.api_domain
  cert_name       = "lyftrr-cert-${random_id.cert_suffix.hex}"
  bootstrap_image = var.bootstrap_image

  # Production posture: PITR + 14 backups, autoresize, destroy-protected,
  # activation policy left to the provider default (night mode toggles it via gcloud).
  db_instance_name       = "lyftrr-prod-pg"
  db_tier                = var.db_tier
  db_disk_gb             = var.db_disk_gb
  db_disk_autoresize     = true
  db_deletion_protection = true
  db_backups_enabled     = true

  redis_name      = "lyftrr-redis"
  redis_memory_gb = var.redis_memory_gb

  # secret name → runtime SAs that may read it (values are added out-of-band).
  secrets = {
    "lyftrr-database-url" = ["api", "worker", "ai"]
    "lyftrr-redis-url"    = ["api", "worker", "ai"]
    # worker: migrate/cleanup jobs run as worker and config.ts requires Clerk
    # keys at load time. frontend: Next.js server-side Clerk auth.
    "clerk-secret-key"         = ["api", "worker", "frontend"]
    "clerk-webhook-secret"     = ["api"]
    "razorpay-key-secret"      = ["api", "worker"]
    "razorpay-webhook-secret"  = ["api"]
    "razorpayx-webhook-secret" = ["api"]
    "hms-secret"               = ["api"]
    "hms-webhook-secret"       = ["api"]
    "linkedin-client-secret"   = ["api"]
    "ai-internal-api-key"      = ["api", "worker", "ai"]
    "bull-board-password"      = ["api"]
    # Phone OTP (send/verify) — see command-center/docs/msg91-clerk-mobile-otp-auth-spec.md.
    # MSG91_DEV_STATIC_OTP is NEVER declared here or set in prod's Cloud Run
    # env — apps/backend/src/lib/msg91.ts checks it before real keys and
    # bypasses OTP verification entirely for any phone number if set.
    "msg91-auth-key" = ["api", "worker"]
    # worker: clerk-email-delivery worker sends via Postmark from worker-main.
    "postmark-server-token" = ["api", "worker"]
    "langfuse-secret-key"   = ["ai"]
    # Owner bootstrap runs in the migrate job (worker SA) — nothing else needs it.
    "owner-default-password" = ["worker"]
    # Mobile push: mounted as FILES on api/worker by the deploy pipeline.
    "lyftrr-fcm-sa"   = ["api", "worker"]
    "lyftrr-apns-key" = ["api", "worker"]
  }
  create_placeholder_versions = false

  service_deletion_protection = true
  job_deletion_protection     = true
  min_instances = {
    api       = 1
    worker    = 1
    frontend  = 1
    ai        = 0
    ai_celery = 1
  }
  max_instances = {
    api       = 5
    worker    = 1
    frontend  = 3
    ai        = 3
    ai_celery = 1
  }

  clerk_publishable_key_placeholder = "pk_live_set_via_pipeline"
  owner_bootstrap_enabled           = true
  worker_postmark_secret            = "postmark-server-token"

  depends_on = [google_service_networking_connection.psa, google_project_service.apis]
}
