# Lyftrr Infrastructure (Terraform)

Production + staging on GCP Cloud Run, `asia-south1`, project `lyftrr-492808`.
Architecture: `docs/production-architecture-gcp.md` · operations: `docs/Lyftrr-Infrastructure-KT-Manual.md` ·
inventory: `docs/Lyftrr-Infrastructure-Handover.md` · this layout's design + refactor record:
`docs/terraform-modularization-plan.md`.

> ⚠️ **Read the plan before you apply.** Anything marked *destroy* or *replace* on production, the load
> balancer, Cloud SQL or Redis needs a second pair of eyes. Never use `-target` (a targeted staging destroy
> cascaded into the shared load balancer on 26-Aug-2026). Staging sleep = stop its SQL instance only.

## Layout

```
infra/terraform/
  modules/environment/     ONE complete runtime environment (declared once, used twice)
    main.tf                runtime SAs + IAM, secrets (+ composed DATABASE_URL / REDIS_URL),
                           Cloud SQL, Redis, 5 Cloud Run services, 2 migration jobs,
                           serverless NEGs + backend services + managed cert + invoker bindings
    variables.tf           every per-environment knob (names, tiers, limits, flags, secret list)
    outputs.tf             ids the root wires into the shared load balancer / prod-only resources
  environments.tf          module "prod" { … }  and  module "staging" { … } — the ONLY place
                           per-environment values live
  staging.tf               staging domain / tier variables (the resources are in the module)
  main.tf                  providers, required APIs, Artifact Registry, GCS state backend
  variables.tf             root knobs (project, region, prod domains, tiers, buckets)
  network.tf               VPC, serverless subnet, Cloud NAT, Private Service Access (shared)
  iam.tf                   deployer SA + Workload Identity Federation (keyless GitHub deploys),
                           scheduler SA, prod-only bucket / signBlob grants for the API SA
  cloud-armor.tf           Cloud Armor policy: LB accepts only Cloudflare edge IP ranges
  vendor-integrations.tf   identities for third-party integrations (RevenueCat SA + roles; its key is not managed here)
  loadbalancer.tf          the shared global HTTPS LB — url_map / proxy / forwarding rule fed by
                           module.prod + module.staging outputs; prod cert suffix; CF origin cert
  storage.tf               prod GCS buckets (uploads, private attachments)
  cloudrun-jobs.tf         prod-only nightly cleanup job + Cloud Scheduler trigger
  monitoring.tf            uptime checks, alert policies, notification channel (prod)
  outputs.tf               LB IP, AR path, private IPs, AI URL, WIF provider (non-secret)
  moved-staging.tf / moved-prod.tf   record of the 16-Sep state-only refactor (inert)
```

**Change one environment** → edit its block in `environments.tf`.
**Change how every environment is built** → edit `modules/environment/`.
**Add an environment** → one more `module "…"` block plus its LB host rules in `loadbalancer.tf`.

## Usage

```bash
cd infra/terraform
terraform init                     # GCS backend bucket lyftrr-terraform-state (versioned), prefix prod
terraform plan -out=tfplan         # READ IT — expect "No changes" unless you changed code
terraform apply tfplan
```

State backups before any structural change: `terraform state pull > backup.tfstate` and copy it to
`gs://lyftrr-terraform-state/backups/`.

## Deliberate design choices

- **One module, two instances.** Prod and staging are the same declarations with different inputs, so a
  service-shape change is made once and cannot drift between environments.
- **Deploy pipelines own images and runtime env.** Every Cloud Run service ignores `image`, `env` and
  service-level `scaling` (`lifecycle.ignore_changes`); `gcloud run deploy` / `gcloud run services update`
  never show up as drift. `template.scaling` instance limits ARE Terraform-owned (per-environment inputs).
- **Secret VALUES never in Terraform** — only containers (+ the Terraform-composed DB/Redis URLs). Values are
  added with `gcloud secrets versions add`.
- **Shared edge, isolated data.** Prod and staging share the VPC, NAT, load balancer and Artifact Registry
  (paid once); each has its own SQL instance, Redis, service accounts and secrets.
- **Direct VPC egress** (no serverless connector) — cheaper, GA, lower latency.
- **Staging sleeps by default** (`activation_policy = "NEVER"`, services min 0); wake its SQL with gcloud for a
  test window. Its Redis stays up on purpose (see the 26-Aug note above).
- **Cloud Armor Cloudflare-only** on both backend pairs; all four public hostnames are Cloudflare-proxied.
