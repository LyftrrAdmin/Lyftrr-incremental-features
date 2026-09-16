# Phase 1 of docs/terraform-modularization-plan.md: the staging resources moved
# from flat root addresses into module.staging. Each block renames a state
# entry only — no cloud resource is touched. Resource-level moves cover every
# for_each instance. Delete this file once every operator has applied it.

# service accounts + IAM
moved {
  from = google_service_account.api_staging
  to   = module.staging.google_service_account.api
}
moved {
  from = google_service_account.worker_staging
  to   = module.staging.google_service_account.worker
}
moved {
  from = google_service_account.frontend_staging
  to   = module.staging.google_service_account.frontend
}
moved {
  from = google_service_account.ai_staging
  to   = module.staging.google_service_account.ai
}
moved {
  from = google_project_iam_member.vertex_users_staging
  to   = module.staging.google_project_iam_member.vertex_users
}
moved {
  from = google_service_account_iam_member.deployer_actas_staging
  to   = module.staging.google_service_account_iam_member.deployer_actas
}

# data stores
moved {
  from = google_sql_database_instance.staging
  to   = module.staging.google_sql_database_instance.this
}
moved {
  from = google_sql_database.lyftrr_staging
  to   = module.staging.google_sql_database.this
}
moved {
  from = random_password.db_app_staging
  to   = module.staging.random_password.db_app
}
moved {
  from = google_sql_user.app_staging
  to   = module.staging.google_sql_user.app
}
moved {
  from = google_redis_instance.redis_staging
  to   = module.staging.google_redis_instance.this
}

# secrets
moved {
  from = google_secret_manager_secret.staging
  to   = module.staging.google_secret_manager_secret.this
}
moved {
  from = google_secret_manager_secret_iam_member.staging_access
  to   = module.staging.google_secret_manager_secret_iam_member.this
}
moved {
  from = google_secret_manager_secret_version.database_url_staging
  to   = module.staging.google_secret_manager_secret_version.database_url
}
moved {
  from = google_secret_manager_secret_version.redis_url_staging
  to   = module.staging.google_secret_manager_secret_version.redis_url
}
moved {
  from = google_secret_manager_secret_version.staging_placeholder
  to   = module.staging.google_secret_manager_secret_version.placeholder
}

# Cloud Run services
moved {
  from = google_cloud_run_v2_service.api_staging
  to   = module.staging.google_cloud_run_v2_service.api
}
moved {
  from = google_cloud_run_v2_service.worker_staging
  to   = module.staging.google_cloud_run_v2_service.worker
}
moved {
  from = google_cloud_run_v2_service.frontend_staging
  to   = module.staging.google_cloud_run_v2_service.frontend
}
moved {
  from = google_cloud_run_v2_service.ai_staging
  to   = module.staging.google_cloud_run_v2_service.ai
}
moved {
  from = google_cloud_run_v2_service.ai_celery_staging
  to   = module.staging.google_cloud_run_v2_service.ai_celery
}

# jobs
moved {
  from = google_cloud_run_v2_job.migrate_staging
  to   = module.staging.google_cloud_run_v2_job.migrate
}
moved {
  from = google_cloud_run_v2_job.ai_migrate_staging
  to   = module.staging.google_cloud_run_v2_job.ai_migrate
}

# load-balancer attachment
moved {
  from = google_compute_region_network_endpoint_group.frontend_staging
  to   = module.staging.google_compute_region_network_endpoint_group.frontend
}
moved {
  from = google_compute_region_network_endpoint_group.api_staging
  to   = module.staging.google_compute_region_network_endpoint_group.api
}
moved {
  from = google_compute_backend_service.frontend_staging
  to   = module.staging.google_compute_backend_service.frontend
}
moved {
  from = google_compute_backend_service.api_staging
  to   = module.staging.google_compute_backend_service.api
}
moved {
  from = google_compute_managed_ssl_certificate.staging
  to   = module.staging.google_compute_managed_ssl_certificate.this
}
moved {
  from = google_cloud_run_v2_service_iam_member.frontend_staging_public
  to   = module.staging.google_cloud_run_v2_service_iam_member.frontend_public
}
moved {
  from = google_cloud_run_v2_service_iam_member.api_staging_public
  to   = module.staging.google_cloud_run_v2_service_iam_member.api_public
}
moved {
  from = google_cloud_run_v2_service_iam_member.ai_staging_internal_invoker
  to   = module.staging.google_cloud_run_v2_service_iam_member.ai_internal_invoker
}
