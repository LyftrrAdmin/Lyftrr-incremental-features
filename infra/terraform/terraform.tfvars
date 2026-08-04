# Real values for prod apply — matches the approved plan (docs/production-architecture-gcp.md v1.2).
project_id      = "lyftrr-492808"
region          = "asia-south1"
app_domain      = "app.lyftrr.ai"
api_domain      = "api.lyftrr.ai"
github_repo     = "LyftrrAdmin/Lyftrr"
db_tier         = "db-custom-1-3840"
db_disk_gb      = 20
redis_memory_gb = 1
uploads_bucket  = "lyftrr-uploads-prod"
private_bucket  = "lyftrr-private-prod"
