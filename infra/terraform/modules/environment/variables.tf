# One Lyftrr runtime environment (prod, staging, …): runtime service accounts,
# secrets, Cloud SQL, Redis, the five Cloud Run services, the two migration
# jobs, and the load-balancer attachment (NEGs, backend services, managed cert).
#
# Everything shared between environments — network, PSA, NAT, Artifact Registry,
# WIF/deployer, Cloud Armor, the load balancer itself, monitoring — lives in the
# root and is passed in by id.

variable "project_id" { type = string }
variable "region" { type = string }

variable "name_suffix" {
  description = "Appended to service/job/NEG/backend names: \"\" for prod, \"-staging\" for staging"
  type        = string
}

variable "sa_suffix" {
  description = "Appended to runtime service-account ids: \"\" for prod, \"-stg\" for staging"
  type        = string
}

variable "secret_suffix" {
  description = "Appended to Secret Manager secret names: \"\" for prod, \"-staging\" for staging"
  type        = string
}

variable "sa_display_names" {
  description = "Display names of the four runtime service accounts (kept exact so an existing SA never shows drift)"
  type = object({
    api      = string
    worker   = string
    frontend = string
    ai       = string
  })
}

# --- shared platform inputs ---------------------------------------------------
variable "network_id" { type = string }
variable "subnetwork_id" { type = string }
variable "deployer_sa_email" { type = string }
variable "security_policy_id" {
  description = "Cloud Armor policy attached to both LB backend services"
  type        = string
}

# --- domains / cert -------------------------------------------------------------
variable "app_domain" { type = string }
variable "api_domain" { type = string }
variable "cert_name" {
  description = "Managed-certificate name (prod carries a random suffix; staging is fixed)"
  type        = string
}

variable "bootstrap_image" {
  description = "First-boot image; every service/job ignores image drift afterwards (CI owns revisions)"
  type        = string
}

# --- Cloud SQL ------------------------------------------------------------------
variable "db_instance_name" { type = string }
variable "db_tier" { type = string }
variable "db_disk_gb" { type = number }
variable "db_disk_autoresize" { type = bool }
variable "db_deletion_protection" { type = bool }
variable "db_backups_enabled" {
  description = "true = daily backups + PITR, 14 retained (prod); false = no backups (staging)"
  type        = bool
}
variable "db_activation_policy" {
  description = "null = provider default (ALWAYS); \"NEVER\" = declared asleep (staging)"
  type        = string
  default     = null
}

# --- Redis ----------------------------------------------------------------------
variable "redis_name" { type = string }
variable "redis_memory_gb" { type = number }

# --- Secrets --------------------------------------------------------------------
variable "secrets" {
  description = "Secret name → runtime SA keys (api|worker|frontend|ai) allowed to read it"
  type        = map(list(string))
}
variable "api_extra_secret_env" {
  description = "Extra secret-backed env vars on the api service: ENV_NAME → secret name (must be a key of var.secrets). Deploy-owned at runtime; recorded here for recreates."
  type        = map(string)
  default     = {}
}
variable "worker_extra_secret_env" {
  description = "Extra secret-backed env vars on the worker service: ENV_NAME → secret name (must be a key of var.secrets)."
  type        = map(string)
  default     = {}
}
variable "api_extra_env" {
  description = "Extra PLAIN (non-secret) env vars on the api service, recorded for recreates. Never put a credential here."
  type        = map(string)
  default     = {}
}
variable "worker_extra_env" {
  description = "Extra PLAIN (non-secret) env vars on the worker service, recorded for recreates. Never put a credential here."
  type        = map(string)
  default     = {}
}
variable "ai_extra_secret_env" {
  description = "Extra secret-backed env vars on BOTH AI services (ai + celery): ENV_NAME -> secret name (must be a key of var.secrets). Every AI runtime setting goes on both services."
  type        = map(string)
  default     = {}
}
variable "ai_extra_env" {
  description = "Extra PLAIN (non-secret) env vars on BOTH AI services (ai + celery), recorded for recreates. Never put a credential here."
  type        = map(string)
  default     = {}
}

variable "create_placeholder_versions" {
  description = "Create PLACEHOLDER first versions for non-composed secrets (staging); prod values are added out-of-band"
  type        = bool
}

# --- Cloud Run services ---------------------------------------------------------
variable "service_deletion_protection" { type = bool }
variable "job_deletion_protection" { type = bool }

variable "max_instances" {
  description = "Maximum instances per service (template.scaling — NOT ignored by Terraform, so it must match each environment exactly)"
  type = object({
    api       = number
    worker    = number
    frontend  = number
    ai        = number
    ai_celery = number
  })
}

variable "min_instances" {
  description = "Intended minimum instances per service. Runtime scaling is gcloud/deploy-owned (night mode) and ignored by Terraform; this records intent so a recreate comes up right"
  type = object({
    api       = number
    worker    = number
    frontend  = number
    ai        = number
    ai_celery = number
  })
}

variable "clerk_publishable_key_placeholder" {
  description = "Non-secret placeholder in the migrate job env; the deploy pipeline sets the real value"
  type        = string
}
variable "owner_bootstrap_enabled" {
  description = "Add OWNER_EMAIL / OWNER_DEFAULT_PASSWORD to the migrate job (prod only)"
  type        = bool
}
variable "owner_email" {
  type    = string
  default = "owner@lyftrr.com"
}
variable "postmark_from_email" {
  type    = string
  default = "notifications@lyftrr.com"
}
variable "worker_postmark_secret" {
  description = "Secret name mounted as POSTMARK_SERVER_TOKEN on the worker (null = none)"
  type        = string
  default     = null
}
variable "trust_proxy_hops" {
  description = "Express trust-proxy hop count (Cloudflare + GCP LB = 2)"
  type        = string
  default     = "2"
}

# Intended AI model configuration. Runtime env is deploy-owned (lifecycle
# ignores it) — these values document intent and make a recreate come up right.
variable "ai_chat_model" {
  type    = string
  default = "gemini-3.8-flash"
}
variable "ai_fallback_chat_model" {
  type    = string
  default = "gemini-3.5-flash"
}
variable "ai_vertex_location" {
  description = "Vertex location for chat + embeddings; \"global\" because Gemini 3.8 Flash is served only from the global endpoint"
  type        = string
  default     = "global"
}

# Feature flags (Sep-2026). Runtime env is deploy-owned; these record the
# intended values so a recreate comes up with the features on. The AI flags
# must be identical on ai + ai_celery; the backend pair must be raised together
# with them (authoring makes trajectory generation slower — 60 s times out).
variable "ai_action_authoring_enabled" {
  type    = bool
  default = true
}
variable "ai_role_synthesis_enabled" {
  type    = bool
  default = true
}
variable "ai_role_synthesis_target_enabled" {
  type    = bool
  default = true
}
variable "ai_role_synthesis_timeout_seconds" {
  description = "Must stay below 20: the backend aborts its role-resolution call to the AI service at 20 s"
  type        = number
  default     = 18
}
variable "backend_target_role_readiness_enabled" {
  type    = bool
  default = true
}
variable "backend_trajectory_job_deadline_ms" {
  description = "Trajectory job deadline in ms (code default 60000). 600000 since 21-Sep-2026 (DRIFT-061): action authoring + the Gemini fallback branch can take 60–90 s+ per job"
  type        = number
  default     = 600000
}
