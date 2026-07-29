# VPC + Private Service Access so Cloud SQL and Memorystore get private IPs only,
# reachable from Cloud Run via Direct VPC egress (no serverless connector).

resource "google_compute_network" "vpc" {
  name                    = "lyftrr-vpc"
  auto_create_subnetworks = false
  depends_on              = [google_project_service.apis]
}

resource "google_compute_subnetwork" "serverless" {
  name          = "lyftrr-serverless-${var.region}"
  region        = var.region
  network       = google_compute_network.vpc.id
  ip_cidr_range = "10.10.0.0/24"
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
