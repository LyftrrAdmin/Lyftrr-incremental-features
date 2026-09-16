# Lyftrr Infrastructure — Operations Manual

> **Version 1.0 · 28 August 2026 · Step-by-step guide for operating the Lyftrr dev / staging / production infrastructure.**
> Written so that any engineer with project access can perform day-to-day operations safely, without prior context.
> Companion reference: Lyftrr-Infrastructure-Handover.pdf (what exists & where credentials live).
>
> ⚠️ **Superseded (16 September 2026)** by **Lyftrr-Infrastructure-KT-Manual** (`docs/Lyftrr-Infrastructure-KT-Manual.md` / PDF),
> which carries the current Terraform layout, AI model settings, Cloudflare/Cloud Armor posture and task recipes.
> Kept for reference only — where the two differ, the KT Manual is correct.

---

## 1. One-time setup (before you can operate anything)

**You need:** a Google account with access to GCP project `lyftrr-492808` (ask an Owner/IAM admin),
GitHub access to `LyftrrAdmin/Lyftrr`, and — only for Terraform work — a laptop with the tools below.

**Option A — Cloud Shell (recommended for daily ops, zero setup):**
open [console.cloud.google.com](https://console.cloud.google.com), select project `lyftrr-492808`,
click the `>_` icon (top-right). `gcloud` is pre-authenticated as you. Everything in sections 3–6 works here.

**Option B — local machine (needed for Terraform):**

```bash
# 1. Install Google Cloud SDK, then:
gcloud auth login
gcloud auth application-default login        # ADC for Terraform
gcloud config set project lyftrr-492808

# 2. Install Terraform (>= 1.12), then from the repo:
cd infra/terraform
terraform init                               # state lives in gs://lyftrr-terraform-state
```

**Useful constants:**

| Thing | Value |
|---|---|
| Project / region | `lyftrr-492808` / `asia-south1` |
| Load balancer IP (never changes) | `34.98.122.155` |
| Prod URLs | https://app.lyftrr.com · https://api.lyftrr.com/health |
| Staging URLs | https://staging.lyftrr.com · https://api-staging.lyftrr.com/health |
| Image registry | `asia-south1-docker.pkg.dev/lyftrr-492808/lyftrr/{backend,frontend,ai}` |
| Alert policy IDs (uptime / 5xx) | `13205501559444423532` / `11799955023564784190` |

## 2. The three golden rules

1. **Terraform owns infrastructure; pipelines own images; nobody owns both.** Change machine sizes,
   networks, new services etc. in `infra/terraform/` and apply. Never change those from the console —
   the next `terraform apply` will revert or conflict with you. Env vars and secrets *on services* are
   deploy-owned (safe to change via `gcloud run services update` / console).
2. **Never destroy the staging Redis (or anything LB-adjacent) with `terraform destroy -target`.**
   A dependency cascade from staging reaches the shared load balancer and takes production down
   (verified the hard way, 26-Aug, ~8 min outage). Redis stays up in both environments.
3. **Secret values never go into Git, chat, or documents.** They live in Secret Manager (prod/staging)
   and `.env` files on the dev VPS only.

## 3. Daily operations — sleep & wake (cost control)

### 3.1 Production — NIGHT MODE (end of day)

```bash
# 1. Scale the four always-on services to zero (ai is already min-0)
for s in lyftrr-api lyftrr-worker lyftrr-frontend lyftrr-ai-celery; do
  gcloud run services update $s --region=asia-south1 --min-instances=0 --quiet
done

# 2. Stop the database
gcloud sql instances patch lyftrr-prod-pg --activation-policy=NEVER

# 3. Silence the two alerts that would otherwise fire all night
gcloud alpha monitoring policies update projects/lyftrr-492808/alertPolicies/13205501559444423532 --no-enabled
gcloud alpha monitoring policies update projects/lyftrr-492808/alertPolicies/11799955023564784190 --no-enabled
```

Leave Redis running (rule #2). Overnight cost ≈ ₹165–235/day.

### 3.2 Production — WAKE UP (morning)

```bash
# 1. Start the database first (takes 3–5 minutes)
gcloud sql instances patch lyftrr-prod-pg --activation-policy=ALWAYS

# 2. Scale services back
for s in lyftrr-api lyftrr-worker lyftrr-frontend lyftrr-ai-celery; do
  gcloud run services update $s --region=asia-south1 --min-instances=1 --quiet
done

# 3. Re-enable alerts
gcloud alpha monitoring policies update projects/lyftrr-492808/alertPolicies/13205501559444423532 --enabled
gcloud alpha monitoring policies update projects/lyftrr-492808/alertPolicies/11799955023564784190 --enabled

# 4. Verify (both must return 200; wait a few minutes after step 1)
curl -s -o /dev/null -w "app: %{http_code}\n" https://app.lyftrr.com
curl -s -o /dev/null -w "api: %{http_code}\n" https://api.lyftrr.com/health
```

### 3.3 Staging — sleep / wake

Staging services are always min-0, so only the database matters:

```bash
gcloud sql instances patch lyftrr-staging-pg --activation-policy=NEVER    # sleep
gcloud sql instances patch lyftrr-staging-pg --activation-policy=ALWAYS   # wake (BEFORE any staging deploy)
```

## 4. Deploying code

### 4.1 To DEV — automatic

Merge/push to `develop` → `deploy-develop.yml` deploys to the Hostinger VPS automatically. Nothing to do.

### 4.2 To STAGING — manual promote (the quality gate)

1. **Wake the staging DB** (§3.3) — the pipeline's migration step fails against a stopped database.
2. GitHub → **Actions** → **"Deploy staging (manual promote → Cloud Run)"** → **Run workflow** → Branch **`develop`** → Run.
3. Watch the run (~15 min): CI → 3 images (`staging-<sha>`) → staging migrations → 5 services → health smoke.
4. Test on https://staging.lyftrr.com (note: **emails are intentionally disabled on staging**).
5. When done for the day, put the staging DB back to sleep (§3.3).

### 4.3 To PRODUCTION — merge to main

1. Ensure the release was validated on staging.
2. Merge `develop` → `main` (PR or fast-forward). The push triggers `deploy-prod.yml` automatically:
   CI → images → **migrations before deploy** → 5 services → LB health smoke (~15–20 min).
3. Verify: both prod URLs return 200; check the Actions run is green end-to-end.

The workflow is gated on repo variable `PROD_DEPLOY_ENABLED` — set it to anything other than `true`
to freeze prod deploys (e.g. during an incident).

### 4.4 Emergency manual deploy (pipeline unavailable)

```bash
# Build & push via Cloud Build (from repo root; writes a cloudbuild config with docker build steps
# mirroring the workflow), then roll services:
gcloud run deploy lyftrr-api      --image=<REGISTRY>/backend:<tag>  --region=asia-south1 --quiet
gcloud run deploy lyftrr-worker   --image=<REGISTRY>/backend:<tag>  --region=asia-south1 --quiet
gcloud run deploy lyftrr-frontend --image=<REGISTRY>/frontend:<tag> --region=asia-south1 --quiet
gcloud run deploy lyftrr-ai       --image=<REGISTRY>/ai:<tag>       --region=asia-south1 --quiet
gcloud run deploy lyftrr-ai-celery --image=<REGISTRY>/ai:<tag>      --region=asia-south1 --quiet
```

Run the migrate jobs first if the release contains migrations (§6.1). Frontend must be built with the
prod `NEXT_PUBLIC_*` build-args (see `deploy-prod.yml` for the exact list) — a frontend built with the
wrong args points at the wrong API/Clerk instance.

### 4.5 Rollback

Cloud Run keeps every previous revision:

```bash
gcloud run revisions list --service=lyftrr-api --region=asia-south1        # find the last good one
gcloud run services update-traffic lyftrr-api --region=asia-south1 \
  --to-revisions=<good-revision>=100
```

Do this per affected service. Note: this rolls back *code*, not database migrations — coordinate with
the backend team if a migration must be reversed.

## 5. Managing configuration & secrets

### 5.1 Change / add an environment variable on a service (deploy-owned — safe)

```bash
gcloud run services update lyftrr-api --region=asia-south1 \
  --update-env-vars="MY_FLAG=value"
# Value contains commas? Use a custom delimiter:
gcloud run services update lyftrr-api --region=asia-south1 \
  --update-env-vars='^@^MY_LIST=a,b,c'
# Remove:
gcloud run services update lyftrr-api --region=asia-south1 --remove-env-vars="MY_FLAG"
```

Console equivalent: Cloud Run → service → *Edit & deploy new revision* → Variables & Secrets → Deploy.
Every change creates a new revision (instant, reversible via §4.5). Backend env vars must also be added
to the Zod schema in `apps/backend/src/config.ts` by the backend team.

### 5.2 Rotate / set a secret value

```bash
# Add a new version (services read "latest"):
printf '%s' 'NEW-VALUE' | gcloud secrets versions add <secret-name> --data-file=-

# Running instances keep the old value until a new revision starts — bounce the consumer:
gcloud run services update lyftrr-api --region=asia-south1 --update-labels=rotated=$(date +%s)
```

Never `echo` a secret (shell history) — use `printf` piped, or the Secret Manager console (*+ New version*).
After any rotation, regenerate the `.env.prod` handover snapshot.

### 5.3 Add a brand-new secret

1. Add the name + consumer service accounts to the `secrets` map in `infra/terraform/secrets.tf`
   (staging: `staging_secrets` map in `staging.tf`).
2. `terraform apply` (creates the container + IAM).
3. Load the value (§5.2) — **before** wiring it to a service; Cloud Run refuses revisions that reference an empty secret.
4. Wire it: `gcloud run services update <svc> --update-secrets="ENV_NAME=<secret-name>:latest"`.

## 6. Databases & migrations

### 6.1 Run migrations manually

```bash
# Backend (Drizzle) — job already points at the current image:
gcloud run jobs execute lyftrr-migrate --region=asia-south1 --wait
# AI (SQL files):
gcloud run jobs execute lyftrr-ai-migrate --region=asia-south1 --wait
# Staging equivalents: lyftrr-migrate-staging / lyftrr-ai-migrate-staging
```

To run against a *specific* image first: `gcloud run jobs update lyftrr-migrate --image=<image> --region=asia-south1`.
If a job shows "cannot be run because it is in an error state", re-issue `gcloud run jobs update` with its
current image to re-validate, then execute.

### 6.2 Fresh/clean database bring-up (new environment or disaster recovery)

**Do not run all migrations in one shot** — Drizzle applies pending migrations in a single transaction and
Postgres rejects using an enum value added in the same transaction (error `55P04`). Apply in the proven
checkpoint order by pointing the migrate job at historical images, executing after each:
`backend:manual-dc948a9` → `manual-0eeed8b` → `manual-6359249` → current prod sha → latest.
Then: run the AI migrate job, seed the skills catalog
(`gcloud run jobs update <migrate-job> --command="node,dist/db/scripts/seed-skills.js"` → execute →
**revert the command to** `node,dist/migrate.js`). The Discover plan and owner account are ensured
automatically by the migrate job's bootstrap.

### 6.3 Query the database

Cloud SQL Studio (console → SQL → instance → Cloud SQL Studio) with the dedicated admin DB user.
Instances are private-IP only; there is deliberately no public IP or Auth-Proxy path.

## 7. Monitoring & troubleshooting

**Where to look first:**

| Symptom | Look at |
|---|---|
| Site down / 5xx | Cloud Run → service → Metrics + Logs; check SQL isn't stopped (night mode!) |
| Emails not sending | Postmark dashboard (sender/DKIM), `postmark-server-token` secret, worker logs |
| AI responses wrong/empty | Langfuse (project Lyftrr, Environment=`production`); confirm model isn't `MockChatProvider` — if it is, `LLM_CHAT_PROVIDER=vertex` is missing on the AI service |
| Signup fails "Failed to save your role" | Clerk dashboard → prod webhook endpoint → `user.created` must be subscribed |
| Webhook 500s from Clerk | Known user-delete bug (audit-log trigger) — see handover doc §9 |
| Background jobs stuck | Bull Board on the API (`admin` + `bull-board-password` secret); worker service logs |
| Alert email received | Monitoring → Alerting → the policy links to the affected resource |

**Log queries** (Logs Explorer): `resource.type="cloud_run_revision" resource.labels.service_name="lyftrr-api" severity>=ERROR`.
Backend logs are JSON (pino) with request-class labels; job logs use `resource.type="cloud_run_job"`.

**Common Terraform issues:**

- *State lock error:* someone else (or an interrupted run) holds the lock. Inspect
  `gs://lyftrr-terraform-state/prod/default.tflock` (check Who/Created). If stale, unlock with the
  **numeric generation**, not the UUID:
  `gcloud storage objects describe gs://lyftrr-terraform-state/prod/default.tflock --format="value(generation)"`
  → `terraform force-unlock -force <generation>`.
- *Plan shows scaling/SQL/alert drift after night mode:* expected — `terraform apply` restores the
  daytime posture. (Prod Redis, if ever destroyed, is also recreated by apply, and the redis-url secret
  version is recomposed automatically.)
- *"cannot destroy … without deletion_protection=false":* prod SQL and Cloud Run resources are protected
  on purpose. Stop and reconsider; if genuinely intended, flip the flag in the resource, apply, then destroy.

## 8. Access management

- **Give someone project access:** IAM & Admin → Grant access. Read-only = `Viewer`; operate + deploy =
  `Editor`; IAM changes require an Owner / `Project IAM Admin`.
- **Billing reports:** separate system — a billing-account admin must grant `Billing Account Viewer`
  on account `01A429-50F801-9F7F6F` (project roles do not reveal costs).
- **CI/CD identity:** GitHub Actions deploys as `sa-lyftrr-deployer` via Workload Identity Federation,
  restricted to the `LyftrrAdmin/Lyftrr` repository. No key files exist; nothing to rotate or leak.
- **New DB user for a teammate:** create in Cloud SQL (console), then in Cloud SQL Studio:
  `GRANT lyftrr_app TO <new_user>;` — access is via Cloud SQL Studio only.

## 9. Changing infrastructure (Terraform workflow)

```bash
cd infra/terraform
# 1. Edit the relevant .tf file (services, sizes, secrets map, monitoring, …)
terraform fmt && terraform validate
# 2. ALWAYS review the plan before applying:
terraform plan
#    - "0 to destroy" is what you normally want to see.
#    - Anything being DESTROYED or REPLACED that you didn't intend → stop and investigate.
# 3. Apply:
terraform apply
```

Guard-rails to respect: prod SQL has `deletion_protection = true`; service `image`/`env`/`scaling` are in
`ignore_changes` (deploy-owned — don't try to manage them from Terraform); the load balancer is **shared**
between prod and staging (see rule #2). After structural changes, commit the `.tf` files —
the repo must always match applied reality.

## 10. Quick reference card

| Task | Command / place |
|---|---|
| Prod health | `curl https://api.lyftrr.com/health` + https://app.lyftrr.com |
| Night mode / wake | §3.1 / §3.2 (Cloud Shell friendly) |
| Deploy staging | Actions → Deploy staging → branch `develop` (wake staging DB first) |
| Deploy prod | merge `develop` → `main` |
| Freeze prod deploys | repo variable `PROD_DEPLOY_ENABLED` ≠ `true` |
| Rollback a service | `gcloud run services update-traffic <svc> --to-revisions=<rev>=100` |
| Rotate a secret | `printf '%s' 'value' \| gcloud secrets versions add <name> --data-file=-` + bounce service |
| Run migrations | `gcloud run jobs execute lyftrr-migrate --region=asia-south1 --wait` |
| Logs | Console → Cloud Run → service/job → Logs |
| AI traces | us.cloud.langfuse.com → project Lyftrr → Environment filter |
| DB console | Cloud SQL Studio (private-IP instances, browser only) |
| Queues | Bull Board on the API (`admin` / secret) |
