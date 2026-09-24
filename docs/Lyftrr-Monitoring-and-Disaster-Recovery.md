# Lyftrr Platform — Monitoring, Logging & Disaster Recovery

> **Version 1.0 · 22 September 2026 · Prepared for client handover**
> Companion documents: `Lyftrr-System-Architecture-Arc42.md` (what the system is), `Lyftrr-Infrastructure-KT-Manual.md`
> (step-by-step operating recipes — referenced below by section number and title), `Lyftrr-Security-Documentation.md`.
> Everything described here is verified against the live production project on 22-Sep-2026 unless marked *recommended*.

---

## 1. Scope and principles

- **Environments:** production (`app.lyftrr.com`, `api.lyftrr.com`) is monitored and alerted; staging and dev have logs and
  metrics but **no alerting by design**.
- **Principle 1 — infrastructure is reproducible:** every environment is declared in Terraform (`infra/terraform`), images
  are kept in Artifact Registry, and secrets are versioned in Secret Manager. Recovery is therefore "restore data, re-apply
  code", never "rebuild by hand".
- **Principle 2 — the database is the only system of record.** Redis (queues, caches, streams) can be lost and rebuilt;
  anything that must survive is in Postgres or Cloud Storage.
- **Principle 3 — roll back code, roll forward data.** A bad release is undone by moving traffic to the previous Cloud Run
  revision; database migrations are written to be backward-compatible so a code rollback never requires a data rollback.

---

## 2. Application monitoring

### 2.1 Health signals

| Signal | Source | Cadence |
|---|---|---|
| `GET https://api.lyftrr.com/health` → `{"status":"ok"}` | Cloud Monitoring uptime check `api-health` (Google's global checkers, through Cloudflare and the load balancer) | every 60 s, 10 s timeout |
| `GET https://app.lyftrr.com/` → 200 | uptime check `frontend-home` | every 5 min |
| Cloud Run built-in metrics — request count, latency percentiles, 4xx/5xx, instance count, CPU and memory, container startup latency | automatic for all five services and four jobs | 1 min |
| Cloud SQL — CPU, memory, disk, connections, replication log storage | automatic | 1 min |
| Memorystore — memory usage ratio, connected clients, evictions, ops/s | automatic | 1 min |
| Background queues — waiting / active / delayed / failed per BullMQ queue | Bull Board on the API (`/admin/queues`, basic auth) | on demand |
| AI request latency per internal endpoint (`request_out … elapsed_ms`) and Vertex retry/fallback events | AI service logs | continuous |
| LLM traces — prompt, retrieved context, model that answered, tokens, latency | Langfuse (environment tag `production`) | per call |

### 2.2 Alert policies (Cloud Monitoring, defined in `infra/terraform/monitoring.tf`)

| Alert | Condition | Meaning | Night mode |
|---|---|---|---|
| **API uptime check failing** | `api-health` failing for 3 minutes | Public API unreachable or unhealthy | silenced overnight |
| **API 5xx error burst** | more than 10 server errors on `lyftrr-api` in 5 minutes | Bad deploy, dependency down, exhausted DB/Redis | silenced overnight |
| **Cloud SQL memory > 90 %** | `lyftrr-prod-pg` memory utilisation above 90 % for 5 minutes | Undersized tier or runaway queries | on |
| **Cloud SQL disk > 85 %** | disk utilisation above 85 % for 5 minutes (auto-resize is on; this catches runaway growth) | Storage growth | on |
| **Redis memory > 80 %** | `lyftrr-redis` usage ratio above 80 % for 5 minutes | Cache growth; eviction risk for queues | on |
| **Background job failures** | log-based metric (worker logs "job failed") more than 3 in 10 minutes | Payout, notification or trajectory jobs failing | on |
| **Budget** | GCP billing budget ₹26,500/month at 80 % and 100 % | Cost overrun | on |

All six policies notify **every address in the `alert_emails` list** (the infrastructure owner, the two client leads and the
shared infra mailbox) — one e-mail channel per recipient, so no single inbox is a point of failure. Adding a recipient is
one line in Terraform (KT Manual section 7 — Monitoring & alerts).

### 2.3 Where to look (dashboards)

| Question | Place |
|---|---|
| Is production up? | Cloud Monitoring → Uptime checks; `curl https://api.lyftrr.com/health` |
| What just changed? | Cloud Run → service → **Revisions** (every deploy is a revision with a timestamp and image tag) |
| Why is it slow? | Cloud Run → service → Metrics (latency, instance count); Cloud SQL → Monitoring; AI logs `elapsed_ms`; Langfuse traces |
| Are jobs stuck? | Bull Board; `lyftrr-worker` logs; admin **stuck payouts** view (`/api/admin/stuck-payouts`) for escrow releases |
| How much are we spending? | Billing → Reports, project `lyftrr-492808` (dev VPS is billed separately) |

### 2.4 Operating thresholds worth knowing

| Resource | Limit / capacity | Alert or guard |
|---|---|---|
| `lyftrr-api` | max 5 instances, 3600 s request timeout (SSE) | 5xx alert; instance cap |
| `lyftrr-worker`, `lyftrr-ai-celery` | exactly 1 instance each (never scale above 1) | Terraform-owned |
| `lyftrr-ai` | 0–3 instances, internal ingress | — |
| Cloud SQL `db-custom-1-3840` | 1 vCPU / 3.75 GB, 20 GB SSD auto-resizing | memory 90 %, disk 85 % alerts |
| Memorystore 1 GB Basic | no replica, no persistence | memory 80 % alert |
| Trajectory job | 600 s deadline (`TRAJECTORY_JOB_DEADLINE_MS`) | user sees a retryable failure after that |
| Rate limits | 100 requests/min per client for authenticated routes (stricter buckets for auth, booking, search) | 429 responses (not alerted) |

---

## 3. Logging and tracing

### 3.1 Cloud Logging

- Every Cloud Run service and job writes stdout/stderr to **Cloud Logging** automatically; no agents to run.
- **Backend** logs are structured JSON (pino): level, timestamp, request id, method, URL, status, `responseTime`,
  a **request class** label (`nav`, `ai`, `payment`, `webhook`, `admin`, `health`, …) and a **correlation id**.
- **AI service** logs are structured lines with event names (`request_in` / `request_out … elapsed_ms`, `llm.retry`,
  `llm.fallback`, `reflexion.*`, `llm.tracing.langfuse_ready`) — enough to reconstruct any request's timeline.
- **Retention:** the `_Default` log bucket keeps **30 days**; the `_Required` bucket (Admin Activity audit logs — who changed
  what in the project) keeps **400 days** and is locked. Longer application-log retention would need a custom bucket or
  a sink (not configured; *recommended* if compliance requires more than 30 days).
- **Credentials in logs:** the API never logs request bodies for webhook or auth routes; Caddy (dev) redacts
  `Authorization` and `Cookie`. Personal data in logs is covered in the Security documentation.

How to read logs: Console → Cloud Run → service → **Logs**, or
`gcloud logging read 'resource.labels.service_name="lyftrr-api" AND severity>=ERROR' --freshness 1h`
(KT Manual section 6.8 — Read logs).

### 3.2 Correlation

The web client sends an `x-correlation-id`; the API logs it and forwards `X-Correlation-Id` to the AI service, whose
middleware adopts it. This lets one user action be followed across API → worker → AI logs and into the Langfuse trace.
*(Observed 22-Sep-2026: the worker-originated AI calls do not always carry the API's id — the backend team has been asked
to propagate the job's correlation id so the chain is unbroken.)*

### 3.3 LLM tracing (Langfuse)

Every model call from the AI service is traced to Langfuse (US region), project "Lyftrr", separated by environment tag
(`production`, `staging`, `default` = dev). A trace shows the prompt, retrieved context, the **model that actually
answered** (primary or fallback), tokens and latency — the first stop for "the AI gave a strange answer" or "why was
this slow". Traces contain the profile snapshot sent to the model; see the Security documentation for the data handling
implications.

### 3.4 Audit trails

| Trail | Where | Retention |
|---|---|---|
| Business audit (`USER_CREATED`, payment and payout transitions, admin actions) | `audit_logs` table — append-only, enforced by a database trigger | with the database (backups + PITR) |
| Cloud administration (IAM changes, secret access, deployments, SQL changes) | Cloud Audit Logs — Admin Activity (`_Required`) | 400 days |
| Code and infrastructure changes | GitHub history (PRs), Terraform state history (bucket versioning) | indefinite |
| Deploys | Cloud Run revisions (image tag = git commit) | until revisions are pruned |

---

## 4. Alerting and escalation

### 4.1 Channels

E-mail only today (Cloud Monitoring notification channels). Recipients: infrastructure owner, two client engineering
leads, shared infra mailbox. Budget alerts additionally reach the billing account's administrators.
*Recommended:* add a paging channel (SMS or Slack/Teams webhook) for the two P1 alerts so an overnight failure is noticed
without someone reading e-mail.

### 4.2 Severity and response

| Severity | Examples | Response target | Who |
|---|---|---|---|
| **P1 — platform down or money at risk** | uptime alert during business hours; payments/payouts failing; data loss suspected | acknowledge within 15 min, mitigate within 1 h (business hours) | infrastructure owner + backend lead |
| **P2 — degraded** | 5xx burst; AI features failing ("could not build trajectory"); background jobs failing | acknowledge within 1 h | infrastructure owner; backend/AI engineer on the failing component |
| **P3 — capacity warning** | Cloud SQL memory/disk, Redis memory alerts | same or next business day | infrastructure owner (Terraform tier change) |
| **P4 — cost** | budget 80 % / 100 % | next business day | infrastructure owner + client lead |

Production is operated in **business hours**; overnight the uptime and 5xx alerts are deliberately silenced because
night mode scales services to zero and stops the database (KT Manual section 6.3 — Night mode). Any change to that
operating model (24×7) means removing night mode and adding a paging channel.

### 4.3 First five minutes (triage)

| Symptom | Check first |
|---|---|
| Uptime alert / site down | Night mode still on? → Cloud Run → Revisions (did a deploy just roll?) → Logs |
| 5xx burst right after a deploy | Roll back the service (section 5.6 below / KT 6.2) and read the logs |
| AI features failing | `lyftrr-ai` + `lyftrr-ai-celery` logs; Langfuse; confirm `LLM_CHAT_PROVIDER`, models and `GOOGLE_CLOUD_LOCATION` are set on **both** AI services; Vertex `429/500/504` lines mean the model provider is degraded — wait/retry, nothing to fix on our side |
| Background jobs piling up | Bull Board; `lyftrr-worker` logs; Redis healthy? |
| SQL / Redis capacity alert | Cloud SQL / Memorystore monitoring; growth is gradual — plan a tier change via Terraform |
| Slow but not failing | Is it the edge? Compare `curl -w '%{time_starttransfer}'` against the service's own latency metric; per-request Cloudflare PoP is in the `cf-ray` response header |

### 4.4 Escalation and communication

1. Responder posts in the team channel: what is affected, since when, what is being done.
2. Client leads are informed for any P1 or any P2 lasting more than 30 minutes.
3. After resolution, a short entry goes into `docs/prod-migration-progress.md` (decision log) — what happened, root cause,
   fix, and any rule added to the KT Manual. The 26-Aug load-balancer incident is the reference example.

---

## 5. Backup and restore

### 5.1 What is protected, and how

| Asset | Protection | Where | Retention / window |
|---|---|---|---|
| **Production database** `lyftrr-prod-pg` | Automated daily backups at 02:30 IST + **point-in-time recovery** (transaction logs) | Google-managed backup storage | 14 daily backups; PITR to any second in the last **7 days** |
| **Uploads and private attachments** (`lyftrr-uploads-prod`, `lyftrr-private-prod`) | Regional durable storage (11-nines objects); **soft delete 7 days** (deleted objects restorable) | Cloud Storage, asia-south1 | 7-day undelete window; object versioning **not** enabled (*recommended* for the private bucket) |
| **Secrets** | Every value change is a new **version**; previous versions stay available until destroyed | Secret Manager | until explicitly destroyed |
| **Container images** | Every deployed tag kept | Artifact Registry `lyftrr` | indefinite (prune policy *recommended* later) |
| **Infrastructure definition** | Terraform code in Git; **state bucket has object versioning** plus manual snapshots under `backups/` (8 as of 22-Sep) | GCS `lyftrr-terraform-state` | indefinite |
| **Source code** | GitHub (`LyftrrAdmin/Lyftrr`), protected branches `develop` / `main` | GitHub | indefinite |
| **Redis** | **Not backed up by design** — Basic tier, no persistence; holds queues, caches, streams | — | rebuilt on recreation (see section 6.4) |
| **Staging / dev databases** | Staging: no backups by design (disposable). Dev `lyftrr-dev-pg`: Google defaults — *verify and decide* | — | — |
| **Vendor-side data** (Clerk users, Razorpay orders, 100ms recordings if any, Langfuse traces) | Vendor responsibility | vendor | per vendor terms |

### 5.2 Database restore — point in time (data corruption, accidental deletion)

1. Decide the target timestamp (just before the bad change). If writes must stop meanwhile, freeze them reversibly:
   switch the API to internal-only ingress (`gcloud run services update lyftrr-api --region asia-south1 --ingress=internal`
   — the load balancer then rejects traffic) and scale the worker to `--min-instances=0` so it drains and stops within
   minutes. Announce the maintenance window to the client leads. Revert both when done.
2. Restore **into a clone first** for inspection (safe, no impact):
   `gcloud sql instances clone lyftrr-prod-pg lyftrr-prod-pg-restore --point-in-time '2026-09-22T06:30:00Z'`
   (≈ 10–20 minutes for a 20 GB instance). Inspect with Cloud SQL Studio.
3. Choose one:
   - **Repair in place** — copy the affected rows from the clone back into production (preferred for a single table or
     a few users; no infrastructure change).
   - **Promote the clone** — point production at the restored instance: update the Terraform instance name, run the gated
     plan/apply (the module recomposes `lyftrr-database-url`), then redeploy the five services so new revisions read the
     new secret version. Expect 30–60 minutes including verification.
4. Verify: `/health` 200, sign in, open a trajectory, check `audit_logs` tail; delete the clone when done.

### 5.3 Database restore — instance or zone failure

Cloud SQL is zonal (`asia-south1-c`). If the instance is unrecoverable:
`gcloud sql backups list --instance lyftrr-prod-pg` → `gcloud sql backups restore <ID> --restore-instance lyftrr-prod-pg`
(same instance, same private IP, secrets and Terraform unchanged) or, if the instance itself is gone, create a new
instance from the backup and follow "promote the clone" above. Data loss = time since the last transaction log shipped
(minutes) or since the last daily backup (if logs are unavailable).

### 5.4 Object restore

Soft-deleted objects can be restored for 7 days: `gcloud storage restore gs://lyftrr-private-prod/<object>`.
Beyond 7 days, or for overwritten objects, there is no copy — hence the recommendation to enable **object versioning**
on the private bucket.

### 5.5 Secret rollback

`gcloud secrets versions list <name>` → `gcloud secrets versions enable <old>` / `disable <bad>` and roll a new revision
(services resolve `latest` at instance start). Full procedure: KT Manual section 6.6 — Rotate a secret.

### 5.6 Application rollback

`gcloud run services update-traffic <service> --to-revisions <GOOD_REVISION>=100` — seconds, no rebuild. Rollback does not
undo migrations; migrations are backward-compatible so old code runs against the new schema. KT Manual section 6.2.

### 5.7 Infrastructure state rollback

A wrong Terraform *state* change (never a cloud change) is undone with `terraform state push <backup>` or by restoring a
previous object version of the state file. Working rules and the backup-before-apply step: `infra/terraform/CLAUDE.md`
and KT Manual section 6.14 — Change the infrastructure itself.

### 5.8 Restore testing

- The **clean-database bring-up** (all migrations from empty in historical checkpoints + seeds) was exercised on staging
  on 26-Aug-2026 and again with every staging release; it is the procedure a full rebuild would use.
- A **production point-in-time restore to a clone has not yet been exercised.** *Recommended:* run it once per quarter
  (≈ 30 minutes, no production impact; cost of the clone for the day ≈ ₹150) and record the date here.

---

## 6. Disaster recovery procedures

Order of restoration for anything larger than a single component: **network + data stores (Terraform) → secrets →
services (pipeline or manual deploy) → load balancer/DNS → verification**. The load balancer is shared by production and
staging; changes to it are made with the full gated plan, never targeted.

| # | Scenario | Detection | Recovery | Expected time |
|---|---|---|---|---|
| **6.1** | Bad release (errors after deploy) | 5xx alert, uptime alert, user reports | Move traffic to the previous revision of each affected service; investigate; fix forward via the pipeline | 5–10 min |
| **6.2** | Data corruption / accidental deletion | Support report, admin check | Point-in-time clone → repair in place (section 5.2) | 30–90 min |
| **6.3** | Cloud SQL instance or zone failure | Uptime + 5xx alerts; Cloud SQL status | Restore latest backup / PITR (section 5.3); if a new instance is needed, Terraform + secret + redeploy | 1–2 h |
| **6.4** | Redis (Memorystore) failure or recreation | Job failures alert, SSE streams dropping, 5xx on queue-backed routes | Terraform recreates the instance and the URL secret version (the night-mode destroy/recreate pattern is proven); redeploy or restart services; the worker re-registers its repeatable sweeps on boot; **delayed escrow releases queued before the failure are lost — run the admin stuck-payouts view and retry releases** (`/api/admin/stuck-payouts`); caches rebuild on demand | 15–30 min + payout check |
| **6.5** | Whole production environment lost (project misconfiguration, mass deletion) | Everything red | `terraform apply` from the code + state (or state backup) recreates network, SQL, Redis, services, LB; restore the database from backup into the new instance; re-add secret versions that Terraform does not compose (vendor keys — from vendor dashboards, per the Handover inventory); run the pipeline or manual deploy; re-point Cloudflare if the LB IP changed | half a day |
| **6.6** | **Region outage** (asia-south1) | GCP status | **Not covered by design** (single region). Recovery = Terraform in another region + restore from the latest backup (confirm the backup storage location before relying on this) + vendor webhook URLs unchanged (hostnames stay) | ~1 day; data loss up to the last backup |
| **6.7** | Credential compromise | Vendor alert, unusual activity, secret seen in chat/logs | Rotate at the vendor, add a new secret version, roll a revision; revoke old; review audit logs | 15–30 min per credential |
| **6.8** | Edge (Cloudflare) issue | Requests failing before reaching GCP (no Cloud Run logs) | Cloudflare status; as last resort grey-cloud the hostnames **and** relax the Cloud Armor policy (Terraform) — a deliberate, reviewed step | 30 min |
| **6.9** | Vendor outage (Clerk, Razorpay, Vertex AI, 100ms) | Feature-specific errors; vendor status pages | Nothing to restore on our side: AI has retry + fallback model + deterministic fallbacks; payments/webhooks retry from the vendor; communicate to users | vendor-dependent |
| **6.10** | Operator unavailable / laptop lost | — | All access is IAM-based (console, Cloud Shell); Terraform state in GCS; no local-only secrets. A second operator with the roles in KT Manual section 2 can do everything | no data risk |

---

## 7. Recovery objectives (RPO / RTO)

No formal RPO/RTO has been contractually defined yet. The table states what the **current configuration delivers** and a
**proposed target** for the client to agree.

| Asset / scenario | Current RPO (max data loss) | Current RTO (time to service) | Proposed target |
|---|---|---|---|
| Production database — corruption, PITR available | ≈ minutes (transaction logs) | 30–90 min | RPO 15 min · RTO 2 h |
| Production database — instance/zone failure | minutes to ≤ 24 h (depends on log availability) | 1–2 h | RPO 1 h · RTO 4 h |
| Uploads / attachments | 0 (durable); deletions recoverable 7 days | minutes | enable versioning on private bucket |
| Redis (queues, caches) | n/a — not a system of record; delayed jobs lost | 15–30 min | add a daily database-driven sweep for overdue escrow releases |
| Application code | 0 | 5–10 min (revision rollback) | — |
| Whole environment rebuild (same region) | last backup / PITR | ~half a day | RTO 8 h |
| Region loss | ≤ 24 h | ~1 day (untested) | decide whether cross-region standby is worth ≈ ₹8,000–12,000/month |

---

## 8. Review and test schedule

| Activity | Frequency | Owner | Record |
|---|---|---|---|
| Alert channel test (trigger a test notification) | monthly | infrastructure owner | tracker |
| Point-in-time restore to a clone | quarterly | infrastructure owner | this document, section 5.8 |
| Review alert thresholds against traffic growth | quarterly / after each traffic event | infrastructure owner + backend lead | `monitoring.tf` |
| Runbook review after any P1/P2 incident | per incident | responder | KT Manual + tracker |
| Managed-certificate removal from the load balancer | before **10-Nov-2026** | infrastructure owner | tracker |

---

## Appendix — quick commands

```bash
# Health
curl -s -o /dev/null -w "%{http_code}\n" https://api.lyftrr.com/health

# Roll back a service
gcloud run revisions list --service lyftrr-api --region asia-south1
gcloud run services update-traffic lyftrr-api --region asia-south1 --to-revisions <GOOD>=100

# Backups and point-in-time clone
gcloud sql backups list --instance lyftrr-prod-pg
gcloud sql instances clone lyftrr-prod-pg lyftrr-prod-pg-restore --point-in-time '<RFC3339 UTC>'

# Undelete an object (within 7 days)
gcloud storage restore gs://lyftrr-private-prod/<object>

# Errors in the last hour
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="lyftrr-api" AND severity>=ERROR' --limit 50 --freshness 1h

# Queue health (Bull Board is on the API; credentials in Secret Manager) — or the admin stuck-payouts view
```

All commands assume `gcloud config set project lyftrr-492808`. Step-by-step versions with context live in the
KT Manual, sections 6.1–6.15.
