output "sa_emails" {
  value = local.sa_email
}

output "sa_names" {
  description = "Full resource names of the runtime SAs (for google_service_account_iam_member.service_account_id)"
  value       = { for k, v in local.sa : k => v.name }
}

output "secret_ids" {
  description = "Secret name → secret_id (for secret_key_ref blocks in the root)"
  value       = { for k, v in google_secret_manager_secret.this : k => v.secret_id }
}

output "sql_private_ip" {
  value = google_sql_database_instance.this.private_ip_address
}

output "sql_instance_name" {
  value = google_sql_database_instance.this.name
}

output "redis_host" {
  value = google_redis_instance.this.host
}

output "service_names" {
  value = {
    api       = google_cloud_run_v2_service.api.name
    worker    = google_cloud_run_v2_service.worker.name
    frontend  = google_cloud_run_v2_service.frontend.name
    ai        = google_cloud_run_v2_service.ai.name
    ai_celery = google_cloud_run_v2_service.ai_celery.name
  }
}

output "ai_uri" {
  description = "Internal-only URL — set as AI_SERVICE_URL on api/worker (deploy pipeline)"
  value       = google_cloud_run_v2_service.ai.uri
}

output "frontend_backend_id" {
  value = google_compute_backend_service.frontend.id
}

output "api_backend_id" {
  value = google_compute_backend_service.api.id
}

output "cert_id" {
  value = google_compute_managed_ssl_certificate.this.id
}
