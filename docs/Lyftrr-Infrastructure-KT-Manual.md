# Lyftrr Infrastructure — Operations & Knowledge-Transfer Manual

> **Version 1.0 · 16 September 2026 · Prepared for the client operations team**
> **Scope:** infrastructure only — the **Dev**, **Staging** and **Production** environments: how they are built,
> how code reaches them, and how to operate them day to day. Application features and product behaviour are out of scope.
> **Companion reference:** `Lyftrr-Infrastructure-Handover.md` — the full inventory of every resource and where every credential lives.
> **Security note:** this manual never contains a credential value. It tells you *where* each credential lives and *how* to use it.

---

## How to use this manual

| If you want to… | Go to section |
|---|---|
| Understand the three environments and how a release moves between them | **1. The three environments** |
| Get a new team member set up with access and tools | **2. Access & tooling for a new operator** |
| Operate a specific environment day to day | **3. Production** · **4. Staging** · **5. Dev** |
| Do a specific task — deploy, roll back, night mode / wake, change a setting, rotate a secret, run migrations, read logs, add an operator, change infrastructure | **6. Task recipes** (15 step-by-step procedures, 6.1 – 6.15) |
| Understand the alerts and what to do in the first five minutes when one fires | **7. Monitoring & alerts** |
| Know what must **never** be done — read before touching Terraform or Staging | **8. Hard rules** |
| Understand and control monthly cost | **9. Cost controls** |
| Look up an ID, resource name, command or related document quickly | **10. Quick reference** |

---

## 1. The three environments

| | **Dev** | **Staging** | **Production** |
|---|---|---|---|
| Purpose | Daily feature work and QA | Release-candidate validation on prod-identical infrastructure | Live users |
| Platform | Hostinger VPS, Docker Compose | GCP Cloud Run (same project as prod, fully separate data) | GCP Cloud Run |
| Git branch | `develop` | promoted from `develop` (manual) | `main` |
| How code gets there | **Automatic** on every push to `develop` | **Manual** — GitHub Actions → *Deploy staging* → Run workflow | **Automatic** on every push to `main` |
| App URL | lyftrr.ai domains (VPS) | https://staging.lyftrr.com | https://app.lyftrr.com |
| API URL | lyftrr.ai domains (VPS) | https://api-staging.lyftrr.com | https://api.lyftrr.com |
| Database | Postgres container | Cloud SQL `lyftrr-staging-pg` (small, no backups) | Cloud SQL `lyftrr-prod-pg` (PITR + 14 daily backups) |
| Redis | container | Memorystore `lyftrr-redis-staging` | Memorystore `lyftrr-redis` |
| Vendor keys | test / dev tier | test / dev tier | test tier at launch (live-key "vendor wave" is a separate, later step) |
| Normal posture | always on | **asleep** — wake it for a test cycle | on in business hours; **night mode** overnight |

**Release flow — the one rule that matters:**

```
develop  ──auto──▶  Dev VPS (team soak)
develop  ──manual─▶  Staging (quality gate: same images, same migrations, same pipeline steps as prod)
main     ──auto──▶  Production
```

Nothing is tried on Production first. A release that has not run on Staging does not go to `main`.

**GCP essentials:** project **`lyftrr-492808`**, region **`asia-south1`** (Mumbai). Prod and Staging share one
Global HTTPS Load Balancer (static IP **34.98.122.155**), one VPC, one Artifact Registry
(`asia-south1-docker.pkg.dev/lyftrr-492808/lyftrr`). DNS is on Cloudflare (zone `lyftrr.com`); all four records —
`app`, `api`, `staging`, `api-staging` — are **proxied (orange cloud)**, and a Cloud Armor policy on the
origin LB (`lyftrr-cf-only`) accepts traffic only from Cloudflare's edge IP ranges.

---

## 2. Access & tooling for a new operator

| What | Why you need it | How it is granted |
|---|---|---|
| **GCP project `lyftrr-492808`** | Everything in Staging and Production | Project owner adds you in *IAM & Admin*. Day-to-day operations need **Editor** (or: Cloud Run Admin + Cloud SQL Admin + Secret Manager Admin + Logs Viewer + Monitoring Editor) |
| **`gcloud` CLI** | All operational commands in this manual | Install the Google Cloud SDK, then run the one-time setup below |
| **Terraform ≥ 1.12** | Only for *infrastructure-shape* changes (section 6.14) — not for daily ops | Install locally; state lives in GCS bucket `lyftrr-terraform-state` |
| **GitHub repo `LyftrrAdmin/Lyftrr`** | Triggering deploys, reading pipeline runs | *Write* to push/promote; *Admin* to edit repository variables, secrets and deploy keys |
| **Cloudflare — zone `lyftrr.com`** | DNS and proxy settings | Cloudflare account admin invites you |
| **Dev VPS SSH** | Operating the dev environment | Your SSH public key is appended to `/root/.ssh/authorized_keys` on the VPS |
| **Cloud SQL Studio** | Browser access to Staging/Prod databases | Uses a dedicated DB admin user; instances are private-IP only — there is deliberately no public IP or proxy path |
| **Langfuse** (`us.cloud.langfuse.com`, project *Lyftrr*) | AI request traces | Invite from the Langfuse organisation admin |
| **Bull Board** (background-job dashboard on the API) | Queue health | User `admin`; password is Secret Manager secret `bull-board-password` |

**One-time local setup**

```bash
gcloud auth login
gcloud config set project lyftrr-492808
gcloud config set run/region asia-south1
gcloud auth application-default login      # only needed if you will run Terraform
```

Everything in this manual assumes `--project lyftrr-492808 --region asia-south1` (set above as defaults).

---

## 3. Production (GCP Cloud Run)

### 3.1 What runs

| Cloud Run service | Role | Scaling | Notes |
|---|---|---|---|
| `lyftrr-api` | Express API — public via the load balancer | min 1 / max 5 | long-lived SSE connections allowed (timeout 3600 s) |
| `lyftrr-worker` | BullMQ background workers | min 1 / **max 1** | runs `dist/worker-main.js`; CPU always on |
| `lyftrr-frontend` | Next.js | min 1 / max 3 | `NEXT_PUBLIC_*` values are **baked at build time** |
| `lyftrr-ai` | FastAPI AI service | min 0 / max 3 | reachable only from inside the project + an internal API key |
| `lyftrr-ai-celery` | Celery worker for AI jobs | min 1 / **max 1** | **never scale above 1** |

| Cloud Run job | What it does | When |
|---|---|---|
| `lyftrr-migrate` | Backend (Drizzle) DB migrations + post-migration bootstrap | every prod deploy, before services roll |
| `lyftrr-ai-migrate` | AI SQL migrations (`infra/sql`) | every prod deploy |
| `lyftrr-plan-selections-cleanup` | nightly data cleanup | Cloud Scheduler, 02:00 UTC |

### 3.2 How a production deploy happens

Push (or merge) to **`main`** → workflow **`deploy-prod.yml`** runs automatically:

1. CI — build + lint
2. Build the 3 container images (`backend`, `frontend`, `ai`) → Artifact Registry
3. **Run both migration jobs** (migrations always run *before* the new code)
4. Deploy the 5 services (new revisions receive 100 % traffic)
5. Health smoke through the public hostnames — `GET https://api.lyftrr.com/health` must return 200

Watch it: GitHub → **Actions** → *CI and deploy (prod)*. The workflow is gated by the repository variable
`PROD_DEPLOY_ENABLED=true`; setting it to anything else freezes production deploys without touching code.
Deploys authenticate to GCP with **keyless Workload Identity Federation** — there are no cloud credentials in GitHub.

### 3.3 Daily health check

```bash
curl -s -o /dev/null -w "app  %{http_code}\n" https://app.lyftrr.com/
curl -s -o /dev/null -w "api  %{http_code}\n" https://api.lyftrr.com/health
```

Both must print `200`. Anything else → section 7 triage.

### 3.4 Settings that must stay as they are on the production API

| Env var on `lyftrr-api` | Value | Why |
|---|---|---|
| `WORKERS_ENABLED` | `false` | background workers run **only** in `lyftrr-worker` |
| `RUN_MIGRATIONS_ON_BOOT` | `false` | migrations run **only** via the `lyftrr-migrate` job |
| `SCHEDULE_CLEANUP_ON_BOOT` | `false` | Cloud Scheduler owns the nightly cleanup |
| `TRUST_PROXY` | `true` | correct client IPs behind the load balancer / Cloudflare |

(The dev VPS runs the *same image* with all three gates defaulting to `true` — same code, different posture.)

### 3.5 Who owns what (important before you change anything)

| Layer | Owner | How you change it |
|---|---|---|
| Network, SQL, Redis, load balancer, service *shape* (CPU/memory, ingress, scaling limits) | **Terraform** (`infra/terraform/`) | edit → `terraform plan` → review → `terraform apply` (section 6.14) |
| Container **images** | **Deploy pipeline** | push to `main` |
| Runtime **environment variables** on the Cloud Run services | **Deploy-owned** — Terraform deliberately ignores them (`ignore_changes`) | `gcloud run services update … --update-env-vars=…` (section 6.5). Terraform will **not** revert these |
| **Secret values** | **Secret Manager** only | add a new secret *version* (section 6.6) — never edit Terraform or GitHub for a value |

---

## 4. Staging (GCP Cloud Run, shared project)

Staging is a **mirror of production at the smallest tiers**: services `lyftrr-{api,worker,frontend,ai,ai-celery}-staging`
(all min 0), jobs `lyftrr-migrate-staging` / `lyftrr-ai-migrate-staging`, its **own** Cloud SQL, Redis, service
accounts (`sa-lyftrr-*-stg`) and secrets (`*-staging`). Nothing in Staging can touch production data.

- **Deliberately no email provider key** on staging → all email sends are skipped (protects the production email quota).
- AI on staging uses the same Vertex AI project, endpoint and models as production: `gemini-3.8-flash` (primary), `gemini-3.5-flash` (fallback on persistent rate limiting), location `global`.

### 4.1 Promote a release candidate to Staging

1. **Wake the staging database first** (section 6.4) — the migration step fails against a stopped instance.
2. GitHub → **Actions** → **"Deploy staging (manual promote → Cloud Run)"** → *Run workflow* → branch **`develop`**.
3. The pipeline builds `staging-<sha>` images → runs staging migrations → deploys the 5 staging services → health smoke.
4. Test on https://staging.lyftrr.com / https://api-staging.lyftrr.com.
5. When done, **put staging back to sleep** (section 6.4).

### 4.2 Sleeping and waking Staging — the only safe way

Staging sleep = **stop the SQL instance. Nothing else.** Services are already min 0 and cost nothing idle.
Staging Redis **stays up on purpose** (≈ ₹2,000–2,500/month) — see section 8 rule 2 for the incident that made this a rule.

---

## 5. Dev (Hostinger VPS, Docker Compose)

### 5.1 How code gets there

Every push to **`develop`** runs **`deploy-develop.yml`**: GitHub Actions opens an SSH session to the VPS and runs
`scripts/deploy-on-server.sh`, which does `git fetch` / `git pull --ff-only origin develop` and restarts the
Compose stack. Watch it in GitHub → Actions.

### 5.2 Layout on the VPS

| | |
|---|---|
| Host | `88.222.241.77` (SSH as `root`, key-based) |
| Repository | `/home/Lyftrr` (a normal git clone of `develop`) |
| Compose file | `/home/Lyftrr/infra/docker-compose.yml` |
| Compose profiles | `web` = Node backend + Next frontend · `ai` = Redis + FastAPI + Celery worker · `ai-db` = pgvector Postgres · `proxy` = Caddy (TLS) |
| Credentials | `.env` per app — `apps/backend/.env`, `apps/frontend/.env`, `apps/AI/.env` (dev/test-tier keys only) |
| GitHub access from the VPS | a dedicated **read-only deploy key** `~/.ssh/lyftrr_deploy`, used via SSH alias `github-lyftrr` (`origin = git@github-lyftrr:LyftrrAdmin/Lyftrr.git`). It is tied to the *repository*, not to any person, so it keeps working when team members change |

### 5.3 Everyday dev commands

```bash
ssh root@88.222.241.77
cd /home/Lyftrr/infra

docker compose --profile web --profile ai ps            # what is running
docker compose logs -f --tail 200 ai                    # follow one service (ai, ai-celery, backend, frontend, caddy…)
docker compose --profile ai up -d --force-recreate ai ai-celery   # restart after editing apps/AI/.env
cd /home/Lyftrr && bash scripts/deploy-on-server.sh     # redeploy dev by hand (same script the pipeline runs)
```

Editing a `.env` on the VPS takes effect only after `--force-recreate` of the affected service(s).

### 5.4 If the dev deploy fails with "Repository not found"

The VPS could not authenticate to GitHub. Check GitHub → repo **Settings → Deploy keys**: the key titled
*lyftrr-vps-deploy* must be present and enabled. Test from the VPS: `ssh -T git@github-lyftrr` should answer
`Hi LyftrrAdmin/Lyftrr! You've successfully authenticated…`.

---

## 6. Task recipes

> All `gcloud` commands assume the defaults from section 2 (`project lyftrr-492808`, `region asia-south1`).

### 6.1 Deploy a release to Production

1. Confirm the release has been **promoted to Staging and tested** (section 4.1).
2. Open a PR `develop → main`, review, merge.
3. GitHub → Actions → watch *CI and deploy (prod)* to green (typically 8–12 minutes).
4. Run the health check (section 3.3). Spot-check the new feature on https://app.lyftrr.com.
5. Keep an eye on the error alert for the next 30 minutes (section 7).

### 6.2 Roll back a bad production deploy

Cloud Run keeps every previous revision. Rolling back is moving traffic — no rebuild needed.

```bash
gcloud run revisions list --service lyftrr-api                      # find the last good revision name
gcloud run services update-traffic lyftrr-api --to-revisions <GOOD_REVISION>=100
```

Repeat for whichever services shipped bad code (`lyftrr-frontend`, `lyftrr-worker`, `lyftrr-ai`, `lyftrr-ai-celery`).

⚠️ **Rollback does not undo database migrations.** If the bad release included a migration, roll the *code* back
first, then decide with the backend team whether a compensating migration is needed. (Migrations are written
to be backward-compatible for exactly this reason.)

### 6.3 Production night mode (evening) and wake (morning)

Saves ≈ ₹350–500 per night. Everything is `gcloud`; anyone with Editor can run it from Cloud Shell.

**Sleep**

```bash
for s in lyftrr-api lyftrr-worker lyftrr-frontend lyftrr-ai-celery; do
  gcloud run services update "$s" --min-instances=0
done
gcloud sql instances patch lyftrr-prod-pg --activation-policy=NEVER
# silence the two alerts that will otherwise fire all night (uptime + 5xx):
gcloud alpha monitoring policies update projects/lyftrr-492808/alertPolicies/13205501559444423532 --no-enabled
gcloud alpha monitoring policies update projects/lyftrr-492808/alertPolicies/11799955023564784190 --no-enabled
```

**Wake** (reverse order — database first; it takes 3–5 minutes to become RUNNABLE)

```bash
gcloud sql instances patch lyftrr-prod-pg --activation-policy=ALWAYS
for s in lyftrr-api lyftrr-worker lyftrr-frontend lyftrr-ai-celery; do
  gcloud run services update "$s" --min-instances=1
done
gcloud alpha monitoring policies update projects/lyftrr-492808/alertPolicies/13205501559444423532 --enabled
gcloud alpha monitoring policies update projects/lyftrr-492808/alertPolicies/11799955023564784190 --enabled
```

Then run the health check (section 3.3). (Alert policies can equally be toggled in the console: *Monitoring → Alerting*.)

### 6.4 Wake Staging for a test cycle / put it back to sleep

```bash
gcloud sql instances patch lyftrr-staging-pg --activation-policy=ALWAYS    # wake (3–5 min)
# … promote + test (section 4.1) …
gcloud sql instances patch lyftrr-staging-pg --activation-policy=NEVER     # sleep
```

That is the **entire** procedure. Do not touch staging Redis or any Terraform target (section 8).

### 6.5 Change a runtime setting (environment variable) on a Cloud Run service

Example — the AI chat models. The AI stack reads its primary and fallback model from `GEMINI_CHAT_MODEL` /
`GEMINI_FALLBACK_CHAT_MODEL` on **both** AI services:

```bash
for s in lyftrr-ai lyftrr-ai-celery; do
  gcloud run services update "$s" \
    --update-env-vars=GEMINI_CHAT_MODEL=gemini-3.8-flash,GEMINI_FALLBACK_CHAT_MODEL=gemini-3.5-flash,GOOGLE_CLOUD_LOCATION=global
done
# verify
gcloud run services describe lyftrr-ai --format="value(spec.template.spec.containers[0].env)"
```

- Each update creates a new revision and shifts traffic to it (zero downtime).
- Terraform ignores runtime env vars on these services, so the change is durable — nothing will revert it.
- Some settings live in groups. `GEMINI_CHAT_MODEL`, `GEMINI_FALLBACK_CHAT_MODEL` and `GOOGLE_CLOUD_LOCATION`
  must agree: Gemini 3.8 Flash is served **only from the `global` endpoint** (it returns 404 on `asia-south1`
  and `us-central1`); the 3.5 Flash fallback and the embedding model are available on `global` as well.
- The fallback is used only after the primary is still rate-limited (HTTP 429) once its retry budget
  (`LLM_RETRY_MAX_ATTEMPTS`, default 5 with exponential backoff) is exhausted — never for other errors.
- For **Staging**, use the `-staging` service names. For **Dev**, edit the `.env` on the VPS and `--force-recreate` (section 5.3).

### 6.6 Rotate a secret

Secret values live **only** in Secret Manager; services reference the `latest` version.

```bash
# 1. add the new value as a new version — piped, so it never appears in shell history or logs
printf '%s' "<NEW_VALUE>" | gcloud secrets versions add <SECRET_NAME> --data-file=-

# 2. running instances keep the old value until a new revision starts — force one per consuming service:
gcloud run services update <SERVICE> --update-secrets=<ENV_VAR_NAME>=<SECRET_NAME>:latest
```

Which services consume which secret is listed in the Handover document (section 5.1 there). After rotating, refresh the
offline snapshot `.env.prod` kept by the operator (it is gitignored and must never be committed).
Never paste a secret value into GitHub, a document, a chat message or a Terraform file.

### 6.7 Run database migrations by hand

Normally the deploy pipeline runs these. To run them manually (for example after a rollback decision):

```bash
gcloud run jobs execute lyftrr-migrate    --wait     # backend (Drizzle) + bootstrap
gcloud run jobs execute lyftrr-ai-migrate --wait     # AI SQL
```

**Bringing up a brand-new (empty) database — DR or a new environment** has two extra rules learned the hard way:

1. Apply migrations in **historical checkpoints**, not all at once. Drizzle runs pending migrations in one
   transaction and Postgres refuses to *use* a newly added enum value in the same transaction (error `55P04`).
   Point the migrate job at successive historical images and run it once per checkpoint.
2. **Seed the skills catalogue** afterwards (`node dist/db/scripts/seed-skills.js` via a temporary migrate-job
   command override — then revert the command). The default plan and owner account are created automatically.

### 6.8 Read logs

Console: **Cloud Run → (service or job) → Logs**. Backend logs are structured JSON; the AI service logs
`llm.tracing.langfuse_ready` on boot when tracing is healthy.

```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="lyftrr-api" AND severity>=ERROR' \
  --limit 50 --freshness 1h
```

Swap the service name for `lyftrr-worker`, `lyftrr-ai`, etc. For jobs use `resource.type="cloud_run_job"`.

### 6.9 Inspect an AI request (trace)

Langfuse → project **Lyftrr** → filter **Environment = `production`** (staging/dev traces carry their own tags).
Each trace shows the prompt, retrieved context, the model that actually answered (`gemini-3.8-flash`, or
`gemini-3.5-flash` when the fallback served the request), tokens and latency.

### 6.10 Check background queues

Bull Board is served by the API (`admin` / secret `bull-board-password`). Look for growing *waiting* counts or
*failed* jobs; the *background-job failures* alert (section 7) fires on the latter automatically.

### 6.11 Open the database

**Cloud SQL → instance → Cloud SQL Studio** (browser) with the dedicated admin DB user. Instances have **no public
IP** and there is no Auth-Proxy path by decision — Studio is the only interactive access.

### 6.12 Prepare for a traffic event (launch, campaign)

Raise the API ceiling ahead of time and lower it afterwards; the worker and Celery stay at 1.

```bash
gcloud run services update lyftrr-api --max-instances=10      # before
gcloud run services update lyftrr-api --max-instances=5       # after
```

The detailed playbook (what to watch, when to scale SQL) is `docs/event-runbook.md`.

### 6.13 Add or remove an operator

| Grant / revoke | Where |
|---|---|
| GCP roles (section 2) | IAM & Admin → project `lyftrr-492808` |
| GitHub repo access | repo Settings → Collaborators & teams |
| Dev VPS SSH | add/remove the person's public key in `/root/.ssh/authorized_keys` |
| Cloudflare | account → Members |
| Langfuse | organisation → Members |

Because the VPS pulls code with a repository deploy key (section 5.2) and CI uses keyless federation, **removing a person
never breaks a pipeline**.

### 6.14 Change the infrastructure itself (Terraform)

Only for changing *shape*: a new bucket, a scaling ceiling in code, an alert, a new secret container, a service.

**Where things are.** The code is modular: `modules/environment/` declares one complete runtime environment
(runtime SAs, secrets, Cloud SQL, Redis, the five services, migration jobs, LB attachment). `environments.tf`
instantiates it twice — `module.prod` and `module.staging` — and is the only place per-environment values live
(tiers, instance limits, secret list, flags). Shared pieces stay in the root: `network.tf`, `main.tf` (APIs,
Artifact Registry), `iam.tf` (WIF, deployer), `vendor-integrations.tf` (third-party integration identities such as
the RevenueCat service account), `cloud-armor.tf`, `loadbalancer.tf` (fed by module outputs),
`storage.tf`, `cloudrun-jobs.tf` (nightly cleanup), `monitoring.tf`. To change something for **one**
environment, edit its block in `environments.tf`; to change how **every** environment is built, edit the module.
The `moved-*.tf` files are the record of the 16-Sep refactor and are inert.

#### 6.14.1 First-time setup on a new machine (≈15 minutes, read-only)

1. **Tools:** Terraform ≥ 1.7 (the team runs 1.12), the Google Cloud SDK, git.
2. **GCP roles** on project `lyftrr-492808` (ask the project owner): **Editor**, plus — because Terraform manages
   service accounts, Workload Identity Federation and the private-service peering — `roles/iam.serviceAccountAdmin`,
   `roles/iam.workloadIdentityPoolAdmin`, `roles/servicenetworking.networksAdmin`, and `roles/secretmanager.admin`
   (to change *who may read* a secret; values are never Terraform's business).
3. **Authenticate twice** — once for `gcloud`, once for Terraform's Application Default Credentials:
   ```bash
   gcloud auth login
   gcloud config set project lyftrr-492808
   gcloud auth application-default login
   gcloud auth application-default set-quota-project lyftrr-492808   # avoids "API requires a quota project" errors
   ```
4. **Check out the branch that carries the latest infrastructure code, then initialise:**
   ```bash
   git checkout develop && git pull --ff-only     # or main, right after a release — never an older branch
   cd infra/terraform
   terraform init      # connects to the GCS state (bucket lyftrr-terraform-state, prefix prod),
                       # installs the pinned providers (.terraform.lock.hcl) and the local module
   ```
   The state describes what is live; the code on an older branch does not know about resources declared later
   (a new secret, a service account, an imported console change), so a plan from it proposes to **destroy** them.
   A `- destroy` you did not author means your checkout is behind — pull, do not apply.
   Nothing to fill in: `terraform.tfvars` is committed and holds only non-secret values (project, region, domains,
   tiers, bucket names). Every variable has a default.
5. **Your first plan — and your day-one rule: do not apply anything.**
   ```bash
   terraform plan
   ```
   Expected output is **`No changes. Your infrastructure matches the configuration.`** — or only the "expected
   drift" described in 6.14.3. Anything else means someone changed infrastructure outside Terraform; stop and ask.
   `terraform validate` and `terraform fmt -check -recursive` should both be clean as well.

#### 6.14.2 How to read a plan

| Symbol | Meaning | Your reaction |
|---|---|---|
| `No changes.` | code and cloud agree | the normal state |
| `~ update in-place` | an attribute changes on an existing resource | fine if it is the change you made |
| `+ create` | a new resource | fine if you added it; **suspicious** if you did not — it may already exist in GCP and need an `import` block instead (a bare `apply` would fail with 409) |
| `- destroy` / `-/+ must be replaced` | a resource is deleted (and maybe recreated) | on production, the load balancer, Cloud SQL or Redis → **stop, second person**; a destroy of something you did not touch usually means your branch is behind the latest infrastructure code (see 6.14.1 step 4) |
| `(known after apply)` | a value computed at apply time | normal on new resources |
| `# … has moved to …` | a state rename only, no cloud change | expected during refactors |

Always plan to a file and apply that exact file — `terraform plan -out=tfplan` then `terraform apply tfplan` — so what
you read is what runs. For refactors, the mechanical check is
`terraform show -json tfplan | jq -r '[.resource_changes[].change.actions[]] | unique'` → must print `["no-op"]`.

#### 6.14.3 Expected drift (do not "fix" these in code)

- **Prod in night mode** (6.3): the plan shows `min_instance_count 0 → 1` on the four scaled-down services and
  `activation_policy NEVER → ALWAYS` on `lyftrr-prod-pg`. This is night mode, not a bug. **Applying during night
  mode wakes production** — only do so if that is what you want; otherwise wake with gcloud first and re-plan.
- **Staging awake for a test window:** `activation_policy ALWAYS → NEVER` on `lyftrr-staging-pg`. Applying puts it
  back to sleep, which is fine after the test.
- Runtime env vars, images and service-level labels on Cloud Run **never** appear in a plan — they are deploy-owned
  and ignored by design (3.5). If you expected an env-var change to show up here, use 6.5 instead.

#### 6.14.4 Making a change — two worked examples

**Raise the production API instance ceiling for an event (5 → 8):**
1. `environments.tf` → in `module "prod"` set `max_instances = { api = 8, … }` (leave the others).
2. `terraform fmt && terraform validate`
3. `terraform state pull > backup-$(date +%F).tfstate` and copy it to `gs://lyftrr-terraform-state/backups/`.
4. `terraform plan -out=tfplan` → expect exactly **`1 to change`**: `module.prod.google_cloud_run_v2_service.api`,
   `max_instance_count 5 → 8`, in place. Anything else → stop.
5. `terraform apply tfplan` → `terraform plan` → `No changes.` → `curl` app/api → 200.
6. Commit the one-line change (conventional message). Revert the same way after the event.

**Add a new secret the API will read:**
1. `environments.tf` → `module "prod"` → `secrets` map: `"my-new-secret" = ["api"]`.
2. Plan → expect `+ create` for the secret container **and** one IAM member per reader. Apply.
3. **Before wiring it into any service**, add a value: `printf '%s' "<value>" | gcloud secrets versions add my-new-secret --data-file=-`.
   Cloud Run refuses a revision that references a secret with no version.
4. Attach it to the service with `gcloud run services update … --update-secrets=MY_ENV=my-new-secret:latest` (6.5) —
   runtime env is deploy-owned, not Terraform's.

**Things that are *not* Terraform changes:** runtime env vars (6.5), secret values (6.6), images (the pipelines),
night mode (6.3). Reaching for Terraform for those is the most common new-operator mistake.

#### 6.14.5 Locks, backups, rollback

- **Lock error** (`Error acquiring the state lock`): someone else's `plan`/`apply` may be running. Check the lock's
  `Created` time and `Who` in the message; `terraform force-unlock <ID>` **only** if it is clearly stale (an
  interrupted run from hours ago), never to jump a live apply.
- **State is safe by default:** the bucket has object versioning; the team keeps pre-change backups under
  `backups/`. A wrong *state* operation is reverted with `terraform state push <backup.tfstate>`; a wrong *cloud*
  change is reverted by fixing the code and applying again — never by editing state by hand.
- **Never** `-target` anything, and never destroy staging Redis (section 8, rules 1–2). The Terraform-specific
  rules live in `infra/terraform/CLAUDE.md` and `infra/terraform/README.md`.

---

### 6.15 Purge a Redis cache prefix (after changing derivation / authoring code)

Memorystore Redis has a private IP — nothing outside the VPC can reach it. The **only supported way** to
delete cache keys is the `lyftrr-redis-purge` job (`-staging` for staging), which runs inside the VPC with the
environment's own AI image and `REDIS_URL`. It is safe by construction:

- **Default execution = count only** (nothing deleted): `gcloud run jobs execute lyftrr-redis-purge --wait`
- Deleting needs **both** explicit patterns and `PURGE_CONFIRM=yes`
- It **refuses** anything not under `lyftrr:`, bare wildcards, and the protected prefixes `lyftrr:bars:*`
  (questionnaire anchors, ~30 s per skill to rebuild) and `lyftrr:ragjob:*` (job state)

```bash
# 1. count first
gcloud run jobs execute lyftrr-redis-purge --wait
# 2. delete only the derivation + authoring caches (typical after a milestone-pipeline change)
gcloud run jobs execute lyftrr-redis-purge --wait \
  --args="lyftrr:deriv:*,lyftrr:actions:*" --update-env-vars=PURGE_CONFIRM=yes
```

Read the before/after counts in the execution's logs (Cloud Run → Jobs → `lyftrr-redis-purge` → the execution
→ Logs). **Order matters:** deploy the new code and enable its flags first, *then* purge — purging first only lets
the old code repopulate the cache with stale entries. Console alternative: Cloud Run → Jobs → the job →
**Execute** → *Override container arguments / environment variables*.

---

## 7. Monitoring & alerts

| Monitor | What it watches | Notifies |
|---|---|---|
| 2 uptime checks | `app.lyftrr.com`, `api.lyftrr.com` return 200 | e-mail — one channel per recipient (operator, client leads, shared infra mailbox); the authoritative list is `alert_emails` in `infra/terraform/monitoring.tf` |
| Alert: uptime failure | either check failing | e-mail |
| Alert: 5xx burst | server errors on the API | e-mail |
| Alert: Cloud SQL disk / memory | `lyftrr-prod-pg` pressure | e-mail |
| Alert: Redis memory | `lyftrr-redis` pressure | e-mail |
| Alert: background-job failures | failed BullMQ / Celery jobs | e-mail |
| Budget | ₹26,500/month at 80 % and 100 % | billing e-mail |

The uptime and 5xx policies are the two silenced during night mode (section 6.3) — make sure they are back **on** in the morning.

**Triage — first five minutes**

| Symptom | Check first |
|---|---|
| Uptime alert / site down | Is it night mode with services at min 0 and SQL stopped? If not → Cloud Run → service → Revisions (did a deploy just roll?) → Logs (section 6.8) |
| 5xx burst right after a deploy | Roll back the affected service (section 6.2), then read the logs |
| "Could not build trajectory…" / AI features failing | `lyftrr-ai` and `lyftrr-ai-celery` logs; Langfuse traces (section 6.9); confirm `LLM_CHAT_PROVIDER=vertex`, `GEMINI_CHAT_MODEL`, `GEMINI_FALLBACK_CHAT_MODEL`, `GOOGLE_CLOUD_LOCATION=global` are set on **both** AI services (section 6.5) |
| Background jobs piling up | Bull Board (section 6.10); `lyftrr-worker` logs; is Redis healthy? |
| SQL disk / memory alert | Cloud SQL → instance → Monitoring; growth is usually gradual — plan a tier/disk increase via Terraform (section 6.14) |
| Staging deploy fails at the migration step | The staging database is asleep — wake it (section 6.4) and re-run |
| Dev deploy fails with "Repository not found" | section 5.4 |

---

## 8. Hard rules — never do these

1. **Never merge to `main` without the release having run on Staging.** Staging exists so that images, migrations and pipeline steps are exercised once before live users see them.
2. **Never `terraform destroy -target` the staging Redis (or anything the staging services depend on).** On 26 Aug 2026 a targeted destroy cascaded through Terraform's dependency graph into the *shared* load balancer and took **production down for ~8 minutes**. Staging sleep is *SQL stop only* — Redis stays up as the price of safety.
3. **Never `terraform apply` a plan you have not read.** Any `destroy` touching production, the load balancer, SQL or Redis needs a second pair of eyes.
4. **Never turn the production API's env gates back on** (`WORKERS_ENABLED`, `RUN_MIGRATIONS_ON_BOOT`, `SCHEDULE_CLEANUP_ON_BOOT` must stay `false`, section 3.4). Migrations run **only** through the job.
5. **Never scale `lyftrr-worker` or `lyftrr-ai-celery` above 1 instance.**
6. **Never put a credential value anywhere but Secret Manager** (or the VPS `.env` for dev). Not GitHub, not Terraform, not a document, not chat. None of our own workloads use service-account key files — keep it that way (CI uses keyless federation). The single exception is the RevenueCat integration's `revenuecat` service-account key, which lives only in the RevenueCat dashboard; if a new integration needs a key, create the account in Terraform, create the key in the console, and never store the key in the repository or a document.
7. **Never change the AI models and the Vertex location independently** — `GEMINI_CHAT_MODEL`, `GEMINI_FALLBACK_CHAT_MODEL` and `GOOGLE_CLOUD_LOCATION` move together (section 6.5); today all three assume the `global` endpoint. Set them on **both** AI services.
8. **Never expose the databases** — no public IP, no Auth Proxy. Cloud SQL Studio only (a deliberate decision).
9. **Never apply migrations to an empty database in one shot** — use historical checkpoints and seed the skills catalogue (section 6.7).
10. **Never edit the dev VPS deploy pipeline casually** — it is the team's daily loop; changes go through the normal PR review like any other code.
11. **Never deploy staging from a feature branch.** Run the staging workflow from `develop` only, so what passes on staging is exactly what will be merged to `main` (22-Sep-2026).

---

## 9. Cost controls

| Item | Indicative cost (INR) | Lever |
|---|---|---|
| Production, on during business hours | **₹19,500–26,500 / month** (approved budget) | min-instances, night mode |
| Staging, on-demand pattern | **₹4,000–5,000 / month** | keep SQL stopped when not testing; Redis always on (~₹2,000–2,500 of this) |
| Overnight burn with night mode (both envs) | **≈ ₹165–235 / day** | section 6.3 every evening |
| Night mode saving | **≈ ₹350–500 / night** | — |
| AI model usage (Gemini 3.8 Flash; 3.5 Flash fallback) | usage-based, **≈ ₹1.3 per 1,000 trajectories** at Google's 2026 launch pricing (≈ ₹2.5 from January 2027 when list price doubles); 3.5 Flash fallback calls cost ≈ ₹2.9 | outside the fixed budget — watch as volume grows |
| Third-party vendors | ≈ ₹0 at launch (test tiers); live-key "vendor wave" adds ≈ ₹7,500–8,500 / month later | client decision |

Where to look: *Billing → Reports*, filter by project `lyftrr-492808` (dev VPS costs are billed separately by the VPS provider).
The month-by-month scaling model is in `Lyftrr-Sizing-Calculator.html` and the capacity plan PDF.

---

## 10. Quick reference

### Names & IDs

| | |
|---|---|
| GCP project / region | `lyftrr-492808` / `asia-south1` |
| Load balancer IP (prod + staging) | `34.98.122.155` |
| Prod services | `lyftrr-api`, `lyftrr-worker`, `lyftrr-frontend`, `lyftrr-ai`, `lyftrr-ai-celery` |
| Prod jobs | `lyftrr-migrate`, `lyftrr-ai-migrate`, `lyftrr-plan-selections-cleanup` |
| Staging services / jobs | same names + `-staging` |
| Cloud SQL | `lyftrr-prod-pg`, `lyftrr-staging-pg` |
| Redis (Memorystore) | `lyftrr-redis`, `lyftrr-redis-staging` |
| Artifact Registry | `asia-south1-docker.pkg.dev/lyftrr-492808/lyftrr` |
| Terraform state | GCS bucket `lyftrr-terraform-state` |
| Night-mode alert policy IDs | uptime `13205501559444423532` · 5xx `11799955023564784190` |
| Domains | prod `app.lyftrr.com`, `api.lyftrr.com` · staging `staging.lyftrr.com`, `api-staging.lyftrr.com` |
| Workflows | `deploy-develop.yml` (auto, dev) · `deploy-staging.yml` (manual) · `deploy-prod.yml` (auto, gated by `PROD_DEPLOY_ENABLED`) |
| Dev VPS | `root@88.222.241.77`, repo `/home/Lyftrr`, compose `infra/docker-compose.yml` |
| AI model settings (all envs) | `LLM_CHAT_PROVIDER=vertex` · `GEMINI_CHAT_MODEL=gemini-3.8-flash` · `GEMINI_FALLBACK_CHAT_MODEL=gemini-3.5-flash` · `GOOGLE_CLOUD_LOCATION=global` |

### Command cheat-sheet

```bash
# health
curl -s -o /dev/null -w "%{http_code}\n" https://api.lyftrr.com/health
# prod sleep / wake                                 → section 6.3
# staging wake / sleep
gcloud sql instances patch lyftrr-staging-pg --activation-policy=ALWAYS   # / NEVER
# roll back a service
gcloud run services update-traffic <SERVICE> --to-revisions <REVISION>=100
# change a setting
gcloud run services update <SERVICE> --update-env-vars=KEY=value
# rotate a secret
printf '%s' "<VALUE>" | gcloud secrets versions add <SECRET> --data-file=-
# run migrations
gcloud run jobs execute lyftrr-migrate --wait && gcloud run jobs execute lyftrr-ai-migrate --wait
# errors in the last hour
gcloud logging read 'resource.labels.service_name="lyftrr-api" AND severity>=ERROR' --limit 50 --freshness 1h
```

### Related documents

| Document | Use it for |
|---|---|
| `Lyftrr-System-Architecture-Arc42.md` | system architecture (arc42): context, building blocks, runtime/deployment views, decisions, risks |
| `Lyftrr-Security-Documentation.md` | security controls, PII handling, secrets, retention, prioritised gaps |
| `Lyftrr-Monitoring-and-Disaster-Recovery.md` | monitoring, logging, alerting/escalation, backup/restore, DR, RPO/RTO |
| `docs/Lyftrr-Infrastructure-Handover.md` (+ PDF) | Complete resource & credential-location inventory |
| `docs/prod-secrets-runbook.md` | Which secret feeds which service; cutover order; manual/emergency deploy pattern |
| `docs/event-runbook.md` | High-traffic event playbook |
| `docs/terraform-modularization-plan.md` | Terraform layout, the state-only refactor method (moved blocks + plan gate), execution record, and the pending per-environment state split |
| `CLAUDE.md` (repo root) + `infra/terraform/CLAUDE.md` | Operating context for **Claude Code**: clone the repo, open Claude Code, and it already knows the environments, hard rules, commands and past lessons — ask it to perform any recipe in this manual and it will follow these rules |
| `docs/Lyftrr-Claude-Code-Guide.md` (+ PDF) | How to operate this infrastructure with Claude Code: setup, how it behaves here, prompt habits, and example prompts for every recipe above |
| `docs/production-architecture-gcp.md` (+ PDF) | Approved architecture and budget |
| `docs/current-architecture-asbuilt.md` (+ PDF) | As-built reference with sequence diagrams |
| `Lyftrr-Sizing-Calculator.html` + capacity plan PDF | Scaling and cost model |
