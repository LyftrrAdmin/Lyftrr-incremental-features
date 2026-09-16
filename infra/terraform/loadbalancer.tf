# Global External HTTPS LB (shared by prod + staging): one stable anycast IP,
# Google-managed certs + the Cloudflare origin cert, serverless NEGs onto Cloud
# Run. Cloudflare stays in front as DNS/proxy; Cloud Armor (cloud-armor.tf)
# admits only Cloudflare's edge ranges.
#
# Per-environment pieces (NEGs, backend services, managed cert, public-invoker
# bindings) live in modules/environment and are wired in here by output.

resource "google_compute_global_address" "lb_ip" {
  name = "lyftrr-lb-ip"

  # The public front door for prod AND staging (DNS points here). A plan that
  # would destroy it must fail at plan time, not at 21:10 on a weekday.
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_compute_url_map" "lyftrr" {
  name            = "lyftrr-lb"
  default_service = module.prod.frontend_backend_id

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
    default_service = module.prod.frontend_backend_id
  }
  path_matcher {
    name            = "api"
    default_service = module.prod.api_backend_id
  }
  path_matcher {
    name            = "frontend-staging"
    default_service = module.staging.frontend_backend_id
  }
  path_matcher {
    name            = "api-staging"
    default_service = module.staging.api_backend_id
  }
}

# Managed certs are immutable + attached to the proxy, so a prod domain change
# must create the new cert first (unique suffix) and detach/destroy the old one
# after. The suffix is kept here because it is part of the shared edge's identity.
resource "random_id" "cert_suffix" {
  byte_length = 3
  keepers = {
    domains = "${var.app_domain},${var.api_domain}"
  }
}

# Cloudflare Origin CA certificate (*.lyftrr.com + lyftrr.com, valid to 2041).
# Created OUTSIDE Terraform (gcloud, 7-Sep) so the private key never enters
# Terraform state — referenced here read-only. Serves CF→origin TLS; passes
# Full (strict) because Cloudflare trusts its own Origin CA. To rotate: create
# the new cert with gcloud, update the name here, apply, then delete the old one.
data "google_compute_ssl_certificate" "cf_origin" {
  name = "lyftrr-cf-origin"
}

resource "google_compute_target_https_proxy" "lyftrr" {
  name    = "lyftrr-https-proxy"
  url_map = google_compute_url_map.lyftrr.id
  # Prod + staging managed certs side by side (SNI selects) plus the CF origin
  # cert. The Google-managed certs stop auto-renewing while DNS is orange-cloud
  # (their validation needs A records pointing straight at the LB) — the CF
  # origin cert serves the proxied traffic; the managed ones MUST be removed
  # before their expiry (~10 Nov 2026) so an expired exact-match cert can never
  # shadow the wildcard on SNI selection.
  ssl_certificates = [
    module.prod.cert_id,
    module.staging.cert_id,
    data.google_compute_ssl_certificate.cf_origin.id,
  ]
}

resource "google_compute_global_forwarding_rule" "https" {
  name                  = "lyftrr-https"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  target                = google_compute_target_https_proxy.lyftrr.id
  ip_address            = google_compute_global_address.lb_ip.address
  port_range            = "443"

  # Destroying this is the 26-Aug outage. Tripwire.
  lifecycle {
    prevent_destroy = true
  }
}
