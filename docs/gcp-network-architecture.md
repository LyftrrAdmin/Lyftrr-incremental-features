# GCP Production Network Architecture

> Detailed request-path / load balancer / VPC / security view. Manager PDF (with full diagram): `docs/Lyftrr-GCP-Network-Architecture.pdf`.
> Everything here is codified in [infra/terraform/](../infra/terraform/) — reviewable before creation; `apply` gated on approval.

## Topology in one paragraph

There are exactly **two public entry points**: the load balancer's global anycast IP serving `app.lyftrr.ai` and `api.lyftrr.ai` (Cloudflare Pro in front for DNS/WAF, Full-strict TLS). Everything else is private: the AI service, workers and Celery have internal-only ingress (no internet path); Cloud SQL and Redis have private IPs only inside `lyftrr-vpc` (subnet `10.10.0.0/24`, Direct VPC egress, Private Google Access on); outbound calls to Razorpay/Clerk/100ms/Postmark exit through **Cloud NAT** (outbound-only); Google APIs (Vertex, GCS, Secret Manager) ride Private Google Access with attached-service-account auth (no key files).

## Request flow

1. User/browser → Cloudflare (DNS + WAF + DDoS, TLS #1)
2. Cloudflare → LB anycast IP (Full-strict TLS #2, Google-managed cert)
3. Forwarding rule :443 → HTTPS proxy → URL map: `app.*` → frontend backend-service (30s), `api.*` → api backend-service (**3600s — keeps SSE alive**), each via serverless NEG
4. Cloud Run public tier: `lyftrr-frontend` (1–3), `lyftrr-api` (1–5) — ingress **LB-only**, direct `*.run.app` refused
5. api/worker → `lyftrr-ai` over the VPC — AI ingress **internal-only** + `X-Internal-Api-Key`
6. All services/jobs → Cloud SQL :5432 + Redis :6379 on **private IPs** (PSA peering; Redis AUTH)
7. Vendor egress via Cloud NAT (outbound-only); Google APIs via Private Google Access
8. Deploys: GitHub OIDC → WIF (repo-locked, keyless) → Artifact Registry → migration jobs → new revisions (instant rollback to prior revision)
9. Webhooks inbound: Cloudflare → LB → `lyftrr-api`, signature-verified on raw body

## Connection matrix

| Link | Protocol/port | Secured by |
|---|---|---|
| User/webhooks → Cloudflare | HTTPS 443 | Cloudflare TLS + WAF |
| Cloudflare → LB IP | HTTPS 443 | Full-strict (validates Google cert) |
| LB → frontend/api | serverless NEG | Cloud Run ingress = internal+LB only |
| api/worker → ai | HTTPS via VPC | internal-only ingress + internal API key |
| services → Cloud SQL | TCP 5432 private | VPC+PSA, no public IP, `lyftrr_app` non-superuser |
| services → Redis | TCP 6379 private | VPC-only + AUTH |
| services → Vertex/GCS/Secrets | HTTPS Google APIs | Private Google Access + attached SA IAM |
| api/worker → vendors | HTTPS via Cloud NAT | outbound-only; keys from Secret Manager |
| GitHub → GCP | OIDC | WIF pool locked to `LyftrrAdmin/Lyftrr` |
| Scheduler → cleanup job | Cloud Run jobs API | scheduler SA, `run.invoker` on one job |

## Dev (Hostinger) vs Prod (GCP) — what changes

| Layer | Dev today | Prod |
|---|---|---|
| Hosting | 1 VPS, compose, always-on | Cloud Run, auto-scaling, same images |
| Entry/TLS | Caddy + CF origin certs | Global HTTPS LB, managed certs, stable IP; CF Pro |
| AI/workers exposure | AI publicly reachable | internal-only, no internet path |
| Workers | inside API process | dedicated always-on service |
| Cron | in-process timer | Cloud Scheduler → job |
| Migrations | on container boot | CI job before deploy |
| Postgres | dev Cloud SQL micro, public IP | new Enterprise instance, private IP, backups+PITR, clean start |
| Redis | container on VPS | Memorystore private + AUTH |
| Secrets | .env files + mounted key JSON | Secret Manager + attached SAs, zero key files |
| Deploys | SSH + compose (`develop`) | keyless WIF pipeline (`main`), revision rollback |
| Rate limiting | in-memory, spoofable key | Redis-backed, real client IP |
| Monitoring | docker logs | Cloud Logging/uptime/alerts/budget |
| Vendors | test/free tiers | live keys + fresh webhook secrets (dev keeps test tiers) |

**Resilience:** instance crash → auto-replaced; spike → api scales 1→5; bad deploy → shift traffic to previous revision; zonal DB is the accepted lean single point (HA later is a config change, ~₹4,800/mo).
