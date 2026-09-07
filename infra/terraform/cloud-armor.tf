# Cloud Armor: accept LB traffic ONLY from Cloudflare's published IP ranges.
#
# Context (7-Sep): app/api/staging DNS went orange-cloud — every legitimate
# request now arrives via Cloudflare. But the LB IP (34.98.122.155) was public
# DNS knowledge for weeks, so without this policy anyone could still hit it
# directly and bypass Cloudflare entirely — no DDoS shield, and a spoofable
# CF-Connecting-IP header again (the rate limiter keys on it).
#
# Ranges are Cloudflare's published lists (www.cloudflare.com/ips). They change
# rarely (last IPv4 change was years ago); if Cloudflare ever announces new
# ranges, add them here and apply. A stale list fails CLOSED (blocks real
# traffic through a new Cloudflare range) — Cloudflare mails registered
# customers well before that.
#
# Serverless NEGs have no health checks, and uptime checks probe the public
# hostnames (which resolve to Cloudflare), so nothing else needs an allow rule.

resource "google_compute_security_policy" "cloudflare_only" {
  name        = "lyftrr-cf-only"
  description = "Allow only Cloudflare edge IPs; default deny (403)"

  # Cloud Armor caps src_ip_ranges at 10 per rule — Cloudflare's 15 IPv4
  # ranges are split across two rules.
  rule {
    action   = "allow"
    priority = 1000
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = [
          "173.245.48.0/20",
          "103.21.244.0/22",
          "103.22.200.0/22",
          "103.31.4.0/22",
          "141.101.64.0/18",
          "108.162.192.0/18",
          "190.93.240.0/20",
          "188.114.96.0/20",
          "197.234.240.0/22",
          "198.41.128.0/17",
        ]
      }
    }
    description = "Cloudflare IPv4 1/2"
  }

  rule {
    action   = "allow"
    priority = 1001
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = [
          "162.158.0.0/15",
          "104.16.0.0/13",
          "104.24.0.0/14",
          "172.64.0.0/13",
          "131.0.72.0/22",
        ]
      }
    }
    description = "Cloudflare IPv4 2/2"
  }

  rule {
    action   = "allow"
    priority = 1002
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = [
          "2400:cb00::/32",
          "2606:4700::/32",
          "2803:f800::/32",
          "2405:b500::/32",
          "2405:8100::/32",
          "2a06:98c0::/29",
          "2c0f:f248::/32",
        ]
      }
    }
    description = "Cloudflare IPv6"
  }

  # Default rule (priority 2147483647 is mandatory): deny everything else.
  # 403 rather than 404 — honest signal, and distinguishable in logs from a
  # genuine app 404.
  rule {
    action   = "deny(403)"
    priority = 2147483647
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = ["*"]
      }
    }
    description = "default deny - not from Cloudflare"
  }
}
