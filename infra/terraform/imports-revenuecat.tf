# The prod RevenueCat secrets and their api-SA access were created with gcloud
# on 7-Dec-2026 (a full apply would also have touched paused staging). These
# blocks make the next full apply adopt them instead of failing with 409.
# Delete this file once that apply has run and `plan` shows No changes.

import {
  to = module.prod.google_secret_manager_secret.this["revenuecat-webhook-secret"]
  id = "projects/lyftrr-492808/secrets/revenuecat-webhook-secret"
}

import {
  to = module.prod.google_secret_manager_secret.this["revenuecat-secret-api-key"]
  id = "projects/lyftrr-492808/secrets/revenuecat-secret-api-key"
}

import {
  to = module.prod.google_secret_manager_secret_iam_member.this["revenuecat-webhook-secret/sa-lyftrr-api@lyftrr-492808.iam.gserviceaccount.com"]
  id = "projects/lyftrr-492808/secrets/revenuecat-webhook-secret roles/secretmanager.secretAccessor serviceAccount:sa-lyftrr-api@lyftrr-492808.iam.gserviceaccount.com"
}

import {
  to = module.prod.google_secret_manager_secret_iam_member.this["revenuecat-secret-api-key/sa-lyftrr-api@lyftrr-492808.iam.gserviceaccount.com"]
  id = "projects/lyftrr-492808/secrets/revenuecat-secret-api-key roles/secretmanager.secretAccessor serviceAccount:sa-lyftrr-api@lyftrr-492808.iam.gserviceaccount.com"
}
