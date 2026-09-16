# Phase 2 of docs/terraform-modularization-plan.md: the production resources
# moved from flat root addresses into module.prod. State renames only — no
# cloud resource is touched. Delete this file once every operator has applied it.

# service accounts + IAM
moved {
  from = google_service_account.api
  to   = module.prod.google_service_account.api
}
moved {
  from = google_service_account.worker
  to   = module.prod.google_service_account.worker
}
moved {
  from = google_service_account.frontend
  to   = module.prod.google_service_account.frontend
}
moved {
  from = google_service_account.ai
  to   = module.prod.google_service_account.ai
}
moved {
  from = google_project_iam_member.vertex_users
  to   = module.prod.google_project_iam_member.vertex_users
}
moved {
  from = google_service_account_iam_member.deployer_actas
  to   = module.prod.google_service_account_iam_member.deployer_actas
}

# data stores
moved {
  from = google_sql_database_instance.prod
  to   = module.prod.google_sql_database_instance.this
}
moved {
  from = google_sql_database.lyftrr
  to   = module.prod.google_sql_database.this
}
moved {
  from = random_password.db_app
  to   = module.prod.random_password.db_app
}
moved {
  from = google_sql_user.app
  to   = module.prod.google_sql_user.app
}
moved {
  from = google_redis_instance.redis
  to   = module.prod.google_redis_instance.this
}

# secrets
moved {
  from = google_secret_manager_secret.secrets
  to   = module.prod.google_secret_manager_secret.this
}
moved {
  from = google_secret_manager_secret_iam_member.access
  to   = module.prod.google_secret_manager_secret_iam_member.this
}
moved {
  from = google_secret_manager_secret_version.database_url
  to   = module.prod.google_secret_manager_secret_version.database_url
}
moved {
  from = google_secret_manager_secret_version.redis_url
  to   = module.prod.google_secret_manager_secret_version.redis_url
}

# Cloud Run services
moved {
  from = google_cloud_run_v2_service.api
  to   = module.prod.google_cloud_run_v2_service.api
}
moved {
  from = google_cloud_run_v2_service.worker
  to   = module.prod.google_cloud_run_v2_service.worker
}
moved {
  from = google_cloud_run_v2_service.frontend
  to   = module.prod.google_cloud_run_v2_service.frontend
}
moved {
  from = google_cloud_run_v2_service.ai
  to   = module.prod.google_cloud_run_v2_service.ai
}
moved {
  from = google_cloud_run_v2_service.ai_celery
  to   = module.prod.google_cloud_run_v2_service.ai_celery
}

# jobs (the nightly cleanup job + scheduler are prod-only and stay in the root)
moved {
  from = google_cloud_run_v2_job.migrate
  to   = module.prod.google_cloud_run_v2_job.migrate
}
moved {
  from = google_cloud_run_v2_job.ai_migrate
  to   = module.prod.google_cloud_run_v2_job.ai_migrate
}

# load-balancer attachment
moved {
  from = google_compute_region_network_endpoint_group.frontend
  to   = module.prod.google_compute_region_network_endpoint_group.frontend
}
moved {
  from = google_compute_region_network_endpoint_group.api
  to   = module.prod.google_compute_region_network_endpoint_group.api
}
moved {
  from = google_compute_backend_service.frontend
  to   = module.prod.google_compute_backend_service.frontend
}
moved {
  from = google_compute_backend_service.api
  to   = module.prod.google_compute_backend_service.api
}
moved {
  from = google_compute_managed_ssl_certificate.lyftrr
  to   = module.prod.google_compute_managed_ssl_certificate.this
}
moved {
  from = google_cloud_run_v2_service_iam_member.frontend_public
  to   = module.prod.google_cloud_run_v2_service_iam_member.frontend_public
}
moved {
  from = google_cloud_run_v2_service_iam_member.api_public
  to   = module.prod.google_cloud_run_v2_service_iam_member.api_public
}
moved {
  from = google_cloud_run_v2_service_iam_member.ai_internal_invoker
  to   = module.prod.google_cloud_run_v2_service_iam_member.ai_internal_invoker
}
