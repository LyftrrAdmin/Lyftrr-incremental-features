# Uptime checks + alert policies (PRD-24). Email channel goes to the ops address.

variable "alert_emails" {
  description = "Email recipients for every monitoring alert — one notification channel each. Add a person here, plan, apply."
  type        = list(string)
  default = [
    "ameen.hussaini@lyftrr.ai",
    "santosh.pal@lyftrr.com",
    "jiten.sharma@lyftrr.com",
    "infra@lyftrr.com",
    "purushotham.putta@lyftrr.com",
  ]
}

resource "google_monitoring_notification_channel" "email" {
  for_each     = toset(var.alert_emails)
  display_name = "Lyftrr Ops Email (${each.key})"
  type         = "email"
  labels = {
    email_address = each.key
  }
}

# The original single channel became the first entry of the set — a state
# rename only, so the existing channel (and its alert history) is kept.
moved {
  from = google_monitoring_notification_channel.email
  to   = google_monitoring_notification_channel.email["ameen.hussaini@lyftrr.ai"]
}

locals {
  alert_channel_ids = [for c in google_monitoring_notification_channel.email : c.id]
}

# --- Uptime checks (external, hit the LB like a real user) -------------------

resource "google_monitoring_uptime_check_config" "api_health" {
  display_name = "api-health"
  timeout      = "10s"
  period       = "60s"

  http_check {
    path         = "/health"
    port         = 443
    use_ssl      = true
    validate_ssl = true
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.project_id
      host       = var.api_domain
    }
  }
}

resource "google_monitoring_uptime_check_config" "frontend" {
  display_name = "frontend-home"
  timeout      = "10s"
  period       = "300s"

  http_check {
    path         = "/"
    port         = 443
    use_ssl      = true
    validate_ssl = true
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.project_id
      host       = var.app_domain
    }
  }
}

# --- Alert policies -----------------------------------------------------------

# API down: uptime check failing from all regions for 3 minutes.
resource "google_monitoring_alert_policy" "api_down" {
  display_name          = "API uptime check failing"
  combiner              = "OR"
  notification_channels = local.alert_channel_ids

  conditions {
    display_name = "api /health failing"
    condition_threshold {
      filter          = "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND metric.label.check_id=\"${google_monitoring_uptime_check_config.api_health.uptime_check_id}\" AND resource.type=\"uptime_url\""
      comparison      = "COMPARISON_GT"
      threshold_value = 1
      duration        = "180s"
      aggregations {
        alignment_period     = "60s"
        per_series_aligner   = "ALIGN_NEXT_OLDER"
        cross_series_reducer = "REDUCE_COUNT_FALSE"
        group_by_fields      = ["resource.label.host"]
      }
      trigger {
        count = 1
      }
    }
  }
}

# API 5xx burst: more than 10 server errors in 5 minutes.
resource "google_monitoring_alert_policy" "api_5xx" {
  display_name          = "API 5xx error burst"
  combiner              = "OR"
  notification_channels = local.alert_channel_ids

  conditions {
    display_name = "lyftrr-api 5xx > 10 in 5m"
    condition_threshold {
      filter          = "metric.type=\"run.googleapis.com/request_count\" AND resource.type=\"cloud_run_revision\" AND resource.label.service_name=\"lyftrr-api\" AND metric.label.response_code_class=\"5xx\""
      comparison      = "COMPARISON_GT"
      threshold_value = 10
      duration        = "0s"
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }
}

# Cloud SQL memory pressure.
resource "google_monitoring_alert_policy" "sql_memory" {
  display_name          = "Cloud SQL memory > 90%"
  combiner              = "OR"
  notification_channels = local.alert_channel_ids

  conditions {
    display_name = "lyftrr-prod-pg memory utilization"
    condition_threshold {
      filter          = "metric.type=\"cloudsql.googleapis.com/database/memory/utilization\" AND resource.type=\"cloudsql_database\" AND resource.label.database_id=\"${var.project_id}:lyftrr-prod-pg\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0.9
      duration        = "300s"
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

# Cloud SQL disk filling up.
resource "google_monitoring_alert_policy" "sql_disk" {
  display_name          = "Cloud SQL disk > 85%"
  combiner              = "OR"
  notification_channels = local.alert_channel_ids

  conditions {
    display_name = "lyftrr-prod-pg disk utilization"
    condition_threshold {
      filter          = "metric.type=\"cloudsql.googleapis.com/database/disk/utilization\" AND resource.type=\"cloudsql_database\" AND resource.label.database_id=\"${var.project_id}:lyftrr-prod-pg\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0.85
      duration        = "300s"
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

# Redis memory pressure (Basic tier evicts / OOMs beyond this).
resource "google_monitoring_alert_policy" "redis_memory" {
  display_name          = "Redis memory > 80%"
  combiner              = "OR"
  notification_channels = local.alert_channel_ids

  conditions {
    display_name = "lyftrr-redis memory usage ratio"
    condition_threshold {
      filter          = "metric.type=\"redis.googleapis.com/stats/memory/usage_ratio\" AND resource.type=\"redis_instance\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0.8
      duration        = "300s"
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

# BullMQ job failures logged by any worker ("[<queue>-worker] job failed").
resource "google_logging_metric" "job_failures" {
  name   = "lyftrr-worker-job-failures"
  filter = "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"lyftrr-worker\" AND textPayload:\"job failed\""

  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "INT64"
  }
}

resource "google_monitoring_alert_policy" "job_failures" {
  display_name          = "Background job failures"
  combiner              = "OR"
  notification_channels = local.alert_channel_ids

  conditions {
    display_name = "worker job failures > 3 in 10m"
    condition_threshold {
      filter          = "metric.type=\"logging.googleapis.com/user/${google_logging_metric.job_failures.name}\" AND resource.type=\"cloud_run_revision\""
      comparison      = "COMPARISON_GT"
      threshold_value = 3
      duration        = "0s"
      aggregations {
        alignment_period   = "600s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }
}

# Channel created with the Monitoring API on 11-Dec-2026 (a full apply would have
# woken staging). Delete this block after the next full apply has imported it.
import {
  to = google_monitoring_notification_channel.email["purushotham.putta@lyftrr.com"]
  id = "projects/lyftrr-492808/notificationChannels/10419139484237885881"
}
