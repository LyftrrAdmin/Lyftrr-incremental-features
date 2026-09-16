# VPC + Private Service Access so Cloud SQL and Memorystore get private IPs only,
# reachable from Cloud Run via Direct VPC egress (no serverless connector).

resource "google_compute_network" "vpc" {
  name                    = "lyftrr-vpc"
  auto_create_subnetworks = false
  depends_on              = [google_project_service.apis]

  # Both environments' SQL/Redis private IPs live in this VPC. Tripwire.
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_compute_subnetwork" "serverless" {
  name          = "lyftrr-serverless-${var.region}"
  region        = var.region
  network       = google_compute_network.vpc.id
  ip_cidr_range = "10.10.0.0/24"
  # Google APIs (Vertex, GCS, Secret Manager, *.run.app) reachable from the VPC
  # without NAT — traffic stays on Google's backbone.
  private_ip_google_access = true
}

# Outbound-only internet access for services with ALL_TRAFFIC VPC egress —
# without NAT the API's calls to Razorpay/Clerk/100ms/Postmark would black-hole.
# No inbound path exists through NAT.
resource "google_compute_router" "router" {
  name    = "lyftrr-router"
  region  = var.region
  network = google_compute_network.vpc.id
}

resource "google_compute_router_nat" "nat" {
  name                               = "lyftrr-nat"
  router                             = google_compute_router.router.name
  region                             = var.region
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"

  log_config {
    enable = true
    filter = "ERRORS_ONLY"
  }
}

# Reserved range + peering for Google managed services (Cloud SQL private IP).
resource "google_compute_global_address" "psa_range" {
  name          = "lyftrr-psa-range"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  prefix_length = 16
  network       = google_compute_network.vpc.id
}

resource "google_service_networking_connection" "psa" {
  network                 = google_compute_network.vpc.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.psa_range.name]
}
