# Lyftrr Production Infrastructure (Terraform)

Target state: `docs/production-architecture-gcp.md` (Cloud Run, asia-south1, project `lyftrr-492808`).

> ⚠️ **APPROVAL GATE:** `terraform apply` creates billable resources (~₹19,500–26,500/month).
> Do NOT apply without management approval. Writing/planning this code is free; applying is not.

## Layout

| File | Contents |
|---|---|
| `main.tf` | providers, required APIs, state backend |
| `variables.tf` / `terraform.tfvars.example` | all knobs |
| `network.tf` | VPC, subnet, Private Service Access peering |
| `data-stores.tf` | Cloud SQL (Postgres 16 + pgvector, private IP) + Memorystore Redis |
| `iam.tf` | per-service service accounts, role bindings, Workload Identity Federation for GitHub |
| `secrets.tf` | Secret Manager containers (values are set out-of-band, never here) |
| `cloudrun-services.tf` | 5 services: frontend, api, worker, ai (internal), ai-celery |
| `cloudrun-jobs.tf` | 3 jobs: migrate, ai-migrate, plan-selections-cleanup + Cloud Scheduler |
| `loadbalancer.tf` | Global HTTPS LB, serverless NEGs, managed certs for app./api. domains |
| `outputs.tf` | IPs, URLs, connection strings (non-secret) |

## Usage

```bash
cd infra/terraform
terraform init          # needs the GCS state bucket to exist (see main.tf comment)
cp terraform.tfvars.example terraform.tfvars   # fill in values
terraform plan          # free — review what would be created
terraform apply         # ⚠️ ONLY after approval
```

## Deliberate design choices

- **CI owns images**: Cloud Run services ignore image changes (`lifecycle.ignore_changes`) — `deploy-prod.yml` deploys new revisions with `gcloud run deploy`; Terraform owns everything else about the services.
- **Secret VALUES never in Terraform**: only `google_secret_manager_secret` containers. Populate versions via `gcloud secrets versions add` or the console.
- **Direct VPC egress** (no serverless connector): cheaper, GA, lower latency.
- **First apply uses a placeholder image** (public hello image) so services come up before the first CI build; the first `main` merge replaces it.
