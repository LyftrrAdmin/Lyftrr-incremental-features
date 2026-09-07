# Global External HTTPS LB: one stable anycast IP for app./api. domains,
# Google-managed certs, serverless NEGs onto Cloud Run. Cloudflare (Pro) stays
# in front as DNS/WAF in Full-strict mode. Caddy is retired in prod.

resource "google_compute_global_address" "lb_ip" {
  name = "lyftrr-lb-ip"
}

resource "google_compute_region_network_endpoint_group" "frontend" {
  name                  = "lyftrr-neg-frontend"
  region                = var.region
  network_endpoint_type = "SERVERLESS"
  cloud_run {
    service = google_cloud_run_v2_service.frontend.name
  }
}

resource "google_compute_region_network_endpoint_group" "api" {
  name                  = "lyftrr-neg-api"
  region                = var.region
  network_endpoint_type = "SERVERLESS"
  cloud_run {
    service = google_cloud_run_v2_service.api.name
  }
}

resource "google_compute_backend_service" "frontend" {
  name                  = "lyftrr-be-frontend"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  protocol              = "HTTPS"
  security_policy       = google_compute_security_policy.cloudflare_only.id
  backend {
    group = google_compute_region_network_endpoint_group.frontend.id
  }
}

resource "google_compute_backend_service" "api" {
  name                  = "lyftrr-be-api"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  protocol              = "HTTPS"
  security_policy       = google_compute_security_policy.cloudflare_only.id
  # No timeout_sec: not supported (nor enforced) with serverless NEGs — SSE
  # stream lifetime is governed by the Cloud Run service timeout (3600s).
  backend {
    group = google_compute_region_network_endpoint_group.api.id
  }
}

resource "google_compute_url_map" "lyftrr" {
  name            = "lyftrr-lb"
  default_service = google_compute_backend_service.frontend.id

  host_rule {
    hosts        = [var.app_domain]
    path_matcher = "frontend"
  }
  host_rule {
    hosts        = [var.api_domain]
    path_matcher = "api"
  }
  host_rule {
    hosts        = [var.staging_app_domain]
    path_matcher = "frontend-staging"
  }
  host_rule {
    hosts        = [var.staging_api_domain]
    path_matcher = "api-staging"
  }

  path_matcher {
    name            = "frontend"
    default_service = google_compute_backend_service.frontend.id
  }
  path_matcher {
    name            = "api"
    default_service = google_compute_backend_service.api.id
  }
  path_matcher {
    name            = "frontend-staging"
    default_service = google_compute_backend_service.frontend_staging.id
  }
  path_matcher {
    name            = "api-staging"
    default_service = google_compute_backend_service.api_staging.id
  }
}

# Managed certs provision only after DNS records point at the LB IP (15min–24h).
# Certs are immutable + attached to the proxy, so a domain change must create
# the new cert first (unique suffix) and detach/destroy the old one after.
resource "random_id" "cert_suffix" {
  byte_length = 3
  keepers = {
    domains = "${var.app_domain},${var.api_domain}"
  }
}

resource "google_compute_managed_ssl_certificate" "lyftrr" {
  name = "lyftrr-cert-${random_id.cert_suffix.hex}"
  managed {
    domains = [var.app_domain, var.api_domain]
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Cloudflare Origin CA certificate (*.lyftrr.com + lyftrr.com, valid to 2041).
# Created OUTSIDE Terraform (gcloud, 7-Sep) so the private key never enters
# Terraform state — referenced here read-only. Serves CF→origin TLS once the
# proxy records go orange; passes Full (strict) because Cloudflare trusts its
# own Origin CA. If it must ever be rotated: create the new cert with gcloud,
# update the name here, apply, then delete the old one.
data "google_compute_ssl_certificate" "cf_origin" {
  name = "lyftrr-cf-origin"
}

resource "google_compute_target_https_proxy" "lyftrr" {
  name    = "lyftrr-https-proxy"
  url_map = google_compute_url_map.lyftrr.id
  # Prod + staging certs side by side (SNI selects). Staging cert lives in
  # staging.tf; while it provisions, prod TLS is unaffected.
  # The Google-managed certs stop auto-renewing once DNS goes orange (their
  # validation needs the A records pointing straight at the LB) — the CF
  # origin cert takes over from them; they can be removed after cutover is
  # proven, and MUST be removed before their expiry (~10 Nov 2026) so an
  # expired exact-match cert can never shadow the wildcard on SNI selection.
  ssl_certificates = [
    google_compute_managed_ssl_certificate.lyftrr.id,
    google_compute_managed_ssl_certificate.staging.id,
    data.google_compute_ssl_certificate.cf_origin.id,
  ]
}

resource "google_compute_global_forwarding_rule" "https" {
  name                  = "lyftrr-https"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  target                = google_compute_target_https_proxy.lyftrr.id
  ip_address            = google_compute_global_address.lb_ip.address
  port_range            = "443"
}

# Public (unauthenticated) invocation for the two LB-fronted services — app-level
# auth is Clerk JWTs. Internal services (worker/ai/celery) get no such binding.
resource "google_cloud_run_v2_service_iam_member" "frontend_public" {
  name     = google_cloud_run_v2_service.frontend.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service_iam_member" "api_public" {
  name     = google_cloud_run_v2_service.api.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# The AI service keeps ingress=internal (unreachable from the internet — only
# VPC egress from our own services can hit it) but must allow unauthenticated
# INVOCATION: the backend's AI client sends only AI_INTERNAL_API_KEY, it has no
# Google ID-token plumbing (works on the VPS, and Cloud Run's IAM check was
# rejecting every call before the app-level key could even be verified).
resource "google_cloud_run_v2_service_iam_member" "ai_internal_invoker" {
  name     = google_cloud_run_v2_service.ai.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}
