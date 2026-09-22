# Third-party integrations that need a GCP identity of their own.
#
# RevenueCat (mobile in-app purchases) reads Google Play data through this
# service account; its JSON key is uploaded to the RevenueCat dashboard. Created
# in the console on 16-Sep-2026, imported into Terraform on 21-Sep-2026. Roles
# follow RevenueCat's documented Google Play setup (Pub/Sub Editor + Monitoring
# Viewer). The KEY is deliberately NOT managed here — key material must never
# enter Terraform state. Rotation = new key in the console → upload to
# RevenueCat → delete the old key; record the date below.
#   user-managed key created: 2026-09-16
resource "google_service_account" "revenuecat" {
  account_id   = "revenuecat"
  display_name = "RevenueCat"
}

resource "google_project_iam_member" "revenuecat" {
  for_each = toset(["roles/pubsub.editor", "roles/monitoring.viewer"])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.revenuecat.email}"
}
