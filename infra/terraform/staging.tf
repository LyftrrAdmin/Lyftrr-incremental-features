# ============================================================================
# STAGING ENVIRONMENT — shared-project design (see docs/Lyftrr-Staging-
# Environment-Proposal.pdf, approved option).
#
# Reuses prod's VPC, PSA, NAT, global LB and Artifact Registry (₹0 extra) and
# duplicates only the compute + data layers at the smallest tiers. Isolation:
# separate SQL instance, Redis, service accounts and secrets — a staging test
# can never touch prod data. Network + LB are shared.
#
# The resources themselves are declared once in modules/environment and
# instantiated here as `module.staging` (environments.tf). Only the staging
# specific inputs live in this file.
#
# Wake/sleep: staging sleeps by default (services min-0, SQL activation NEVER).
#   wake:  gcloud sql instances patch lyftrr-staging-pg --activation-policy=ALWAYS
#   sleep: gcloud sql instances patch lyftrr-staging-pg --activation-policy=NEVER
# ⛔ Never `terraform destroy -target` staging Redis or the composed secret
# versions: on 26-Aug that cascaded through the shared LB and took prod down.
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
