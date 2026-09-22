variable "project_id" {
  type    = string
  default = "lyftrr-492808"
}

variable "region" {
  type    = string
  default = "asia-south1"
}

variable "app_domain" {
  description = "Public frontend domain"
  type        = string
  default     = "app.lyftrr.ai"
}

variable "api_domain" {
  description = "Public API domain (webhooks target this)"
  type        = string
  default     = "api.lyftrr.ai"
}

variable "github_repo" {
  description = "GitHub repo allowed to deploy via Workload Identity Federation (owner/name)"
  type        = string
  default     = "LyftrrAdmin/Lyftrr"
}

variable "db_tier" {
  description = "Cloud SQL machine tier (Enterprise edition, zonal — lean posture)"
  type        = string
  default     = "db-custom-1-3840" # 1 vCPU / 3.75GB
}

variable "db_disk_gb" {
  type    = number
  default = 20
}

variable "redis_memory_gb" {
  type    = number
  default = 1
}

variable "uploads_bucket" {
  description = "Existing GCS uploads bucket to grant the API service account access to"
  type        = string
  default     = "lyftrr-uploads-prod"
}

variable "private_bucket" {
  description = "Existing private GCS bucket (no allUsers binding) for signed-URL attachments (GCS_PRIVATE_BUCKET)"
  type        = string
  default     = "lyftrr-private-prod"
}

# First-boot image before CI has pushed real builds; every service ignores
# image drift afterwards (CI owns revisions).
variable "bootstrap_image" {
  type    = string
  default = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "staging_uploads_bucket" {
  description = "Staging public uploads bucket (avatars). Mirrors uploads_bucket."
  type        = string
  default     = "lyftrr-uploads-staging"
}

variable "staging_private_bucket" {
  description = "Staging private attachments bucket (signed URLs). Mirrors private_bucket."
  type        = string
  default     = "lyftrr-private-staging"
}
