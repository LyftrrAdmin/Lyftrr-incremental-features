output "load_balancer_ip" {
  description = "Point Cloudflare A records for app./api. at this IP (low TTL first)"
  value       = google_compute_global_address.lb_ip.address
}

output "artifact_registry" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.lyftrr.repository_id}"
}

output "cloud_sql_private_ip" {
  value = google_sql_database_instance.prod.private_ip_address
}

output "redis_host" {
  value = google_redis_instance.redis.host
}

output "ai_service_url" {
  description = "Internal-only URL — set as AI_SERVICE_URL on api/worker (deploy pipeline)"
  value       = google_cloud_run_v2_service.ai.uri
}

output "wif_provider" {
  description = "google-github-actions/auth workload_identity_provider value"
  value       = google_iam_workload_identity_pool_provider.github.name
}

output "deployer_service_account" {
  value = google_service_account.deployer.email
}
