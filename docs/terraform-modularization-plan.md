# Terraform Modularization Plan — zero-downtime refactor

> **Status: Phases 0–2 EXECUTED 16 September 2026 (zero downtime, no resource replaced) · Phase 3 (per-environment state) open · Owner: infra**
> Execution record in §9.
> Scope: `infra/terraform/` — 208 state entries (79 staging) in one state file. Goal: a reusable
> `environment` module instantiated for prod and staging, explicit shared `platform` / `edge` modules,
> and (optionally) one state per environment — with **no resource replaced, no traffic interrupted**.

---

## 0. Why

| Today (flat root) | Problem it causes |
|---|---|
| `staging.tf` is a 766-line copy of the prod resources | every service-shape change is made twice; the two drift (e.g. `GOOGLE_CLOUD_LOCATION` was missing on `ai-celery-staging` for weeks) |
| prod + staging share **one state** (`prod/default.tfstate`) | any staging-side `destroy` walks the dependency graph into shared resources — on 26-Aug a targeted staging Redis destroy cascaded into the **shared load balancer** and took prod down for ~8 min |
| the shared LB (`loadbalancer.tf`) references staging backends and the staging cert **by name** | the LB *depends on* staging; removing staging means touching the prod front door |
| no `modules/`, no `module` blocks, one workspace | a third environment (QA / perf / DR) would be another 700-line copy |

The layout was a deliberate launch-speed decision (30-Jul). It is time to pay it down — safely.

## 1. Facts this plan relies on (verified 16-Sep)

- **Terraform v1.12.1**, `required_version >= 1.7` → `moved`, `import` and `removed` blocks are all available (the three primitives that make this refactor state-only).
- **State**: GCS `lyftrr-terraform-state`, prefix `prod`, single object `default.tfstate` (464 KB, last written 27-Aug). Bucket **object versioning is OFF**; soft-delete retention 7 days.
- **Baseline is not converged**: `google_compute_security_policy.cloudflare_only` (Cloud Armor, `lyftrr-cf-only`) exists in GCP — created 7-Sep, attached to all four backend services — but is **absent from state**, so `terraform plan` shows *1 to add, 4 to change*. Applying that plan would fail (`409 already exists`). It must be **imported**, not applied.
- **19 `ignore_changes` lifecycles** (Cloud Run `image`, `env`, `scaling`, `client*`) — runtime env and images are deploy-owned. These must be reproduced *exactly* inside the module or the gate below will show diffs.
- **Coupling map**: `staging.tf` → shared `{vpc, subnetwork.serverless, psa, apis, deployer SA, cloudflare_only}`; `loadbalancer.tf` → staging `{backend_service ×2, managed cert}`; staging services `depends_on` the composed **secret *versions*** (`database_url_staging`, `redis_url_staging`) — this is the edge of the 26-Aug cascade.
- All four public records (`app`, `api`, `staging`, `api-staging`) are Cloudflare-proxied; Cloud Armor accepts only Cloudflare ranges. Nothing in this plan touches DNS, certs or Cloud Armor rules.

## 2. The zero-downtime mechanism

1. **`moved` blocks.** Resources are relocated to new addresses (`google_x.y_staging` → `module.staging.google_x.y`) in code; on `apply`, Terraform rewrites the *state* entry and makes **no cloud API mutation**. The plan prints `# google_x.y_staging has moved to module.staging.google_x.y` lines and nothing else.
2. **The gate — every apply in this plan must satisfy:** `Plan: 0 to add, 0 to change, 0 to destroy.` Check it mechanically, not by eye:
   ```bash
   terraform plan -out=tfplan -detailed-exitcode
   terraform show -json tfplan | jq -r '[.resource_changes[].change.actions[]] | unique'   # must print ["no-op"]
   ```
   Anything else → **do not apply**; fix the code until the plan is moves-only.
3. **No `-target`** anywhere in this work. Targeted operations plus a dependency graph produced the 26-Aug outage.
4. **State backup before every apply** (`terraform state pull > backups/<phase>-<date>.tfstate`, kept outside the repo — in `gs://lyftrr-terraform-state/backups/`), and **bucket object versioning ON** so every write is recoverable.
5. **Tripwires**: temporary `lifecycle { prevent_destroy = true }` on the prod SQL instance, Redis, LB global address, forwarding rule, WIF pool and Artifact Registry. A wrong plan then *fails at plan time* instead of destroying anything. Removed at the end.
6. **Window**: business hours with the operator watching — moves cannot cause downtime, but the safety net only helps if someone is looking. The deploy pipeline may keep running throughout (it only changes images/env, which Terraform ignores).

## 3. Target layout

```
infra/terraform/
  modules/
    platform/      # shared, exists once: project APIs, Artifact Registry, VPC + subnet + PSA + NAT,
                   # WIF pool/provider + deployer SA, Cloud Armor policy, LB global address
    environment/   # instantiated per env: runtime SAs + IAM, secrets (+ TF-composed versions),
                   # Cloud SQL, Redis, 5 Cloud Run services, migrate jobs (+ cleanup job/scheduler
                   # behind a flag), serverless NEGs, backend services (security policy attached),
                   # managed cert, monitoring (behind a flag)
    edge/          # shared: url_map + https proxy + forwarding rule, built from an `envs` MAP
  envs/            # Phase 3 only
    shared/  prod/  staging/
  *.tf             # Phases 1–2: the root keeps calling the modules; `moved` blocks live here
```

**`environment` interface (inputs):** `name_suffix` (`""` | `"-staging"`), `app_domain`, `api_domain`, `db` `{tier, disk_gb, backups, activation_policy, deletion_protection}`, `redis_memory_gb`, `min_instances` map, `secrets` map (name → reader SAs; staging omits postmark), flags `monitoring_enabled`, `cleanup_scheduler_enabled`, `bootstrap_image`, and from platform: `network_id`, `subnetwork_id`, `psa_connection`, `deployer_sa_email`, `security_policy_id`, `region`, `project_id`. **Outputs:** `frontend_backend_id`, `api_backend_id`, `cert_id`, service names, SQL/Redis private IPs.

**`edge` interface:** `envs = { prod = { app_domain, api_domain, frontend_backend_id, api_backend_id, cert_id }, staging = { … } }` → `host_rule` / `path_matcher` via `for_each`, `ssl_certificates` from the map plus the Cloudflare origin cert data source. **Removing an env becomes an in-place url_map/proxy update, never a replacement** — the structural fix for the 26-Aug class of incident.

**Dependency fix carried in the module:** services `depends_on` the secret **resource**, not the secret **version** (values are already read as `latest`). That removes the version → service → NEG → backend → url_map → proxy → forwarding-rule cascade edge.

## 4. Phases

### Phase 0 — converge the baseline and add the safety net (½ day · zero risk)

1. `gcloud storage buckets update gs://lyftrr-terraform-state --versioning`
2. `terraform state pull > backups/phase0-$(date +%F).tfstate` → upload to `gs://lyftrr-terraform-state/backups/`
3. Add to the root:
   ```hcl
   import {
     to = google_compute_security_policy.cloudflare_only
     id = "projects/lyftrr-492808/global/securityPolicies/lyftrr-cf-only"
   }
   ```
   `terraform plan` → expect **1 to import, 0/0/0**. If the live rules differ from `cloud-armor.tf`, the plan shows an in-place update of the *policy* — review the rule diff explicitly before applying. Apply.
4. `terraform plan` → **"No changes."** This is the baseline every later step is measured against. Commit (`infra: import live Cloud Armor policy; baseline converged`). Remove the `import` block in the same or next commit (it is inert once applied).
5. Add the `prevent_destroy` tripwires (§2.5) → plan = "No changes" (lifecycle blocks are not state) → commit.

### Phase 1 — `environment` module, **staging first** (1 day)

1. Create `modules/environment/` by moving the resource blocks out of `staging.tf` **verbatim**, parameterising only names (`"lyftrr-api${var.name_suffix}"`), tiers, flags and the ids listed in §3. Keep every `lifecycle` block byte-for-byte.
2. In the root: `module "staging" { source = "./modules/environment"  name_suffix = "-staging"  … }` plus **79 `moved` blocks**, one per staging resource:
   ```hcl
   moved { from = google_cloud_run_v2_service.api_staging   to = module.staging.google_cloud_run_v2_service.api }
   moved { from = google_sql_database_instance.staging      to = module.staging.google_sql_database_instance.this }
   # … (generate the list from `terraform state list | grep staging`)
   ```
   Indexed resources (`for_each`) keep their keys so the moved addresses match (`…["api"]`).
3. `terraform init` (installs the module) → `plan` → **gate (§2.2)**: moves only. Staging SQL may stay asleep — nothing is mutated. Apply. `plan` → "No changes." Commit.
4. Fix the LB coupling minimally in the same phase: `loadbalancer.tf` now reads `module.staging.frontend_backend_id`, `module.staging.api_backend_id`, `module.staging.cert_id` (still in root — full `edge` module comes in Phase 2). Plan must still be "No changes" (same ids, new expressions).

### Phase 2 — prod into the same module + `platform` / `edge` modules (1 day · business hours)

1. `module "prod" { source = "./modules/environment"  name_suffix = ""  monitoring_enabled = true  cleanup_scheduler_enabled = true … }` plus the prod `moved` blocks (~90). Prod-only resources that do not fit the module cleanly (storage-bucket IAM, WIF) stay in `platform` or root — no forced symmetry.
2. `modules/platform` (network, APIs, AR, WIF, deployer SA, Cloud Armor, LB address) and `modules/edge` (url_map / proxy / forwarding rule driven by the `envs` map) with their `moved` blocks.
3. `plan` → **gate** → apply → `plan` "No changes" → `curl` app/api = 200 (nothing should have changed; verify anyway). Commit.
4. Keep the `moved` blocks for one release cycle, then delete them (safe once every operator's state has been through an apply). Remove the tripwires or keep `prevent_destroy` on SQL/Redis permanently (recommended).

### Phase 3 — one state per environment (optional · ½–1 day · the real blast-radius fix)

- Roots `envs/shared` (platform + edge), `envs/prod`, `envs/staging`, backend prefixes `shared/`, `prod/`, `staging/`.
- Mechanism, still state-only: in the old root, `removed { from = module.staging  lifecycle { destroy = false } }` (forget from state, keep the cloud resources); in `envs/staging`, `import {}` blocks for the 79 resources → plan shows imports only → apply. Repeat for prod. Cross-root values via `terraform_remote_state` (shared → envs: network/subnet/PSA ids, deployer SA, Armor policy id; envs → edge: backend ids, cert id).
- After the split a `terraform destroy` in `envs/staging` **cannot** reach prod or the LB; the edge root simply drops staging's host rules in place.

## 5. Rollback (per phase)

| Phase | If the plan is wrong | If already applied |
|---|---|---|
| 0 | don't apply | `terraform state rm google_compute_security_policy.cloudflare_only` (cloud untouched) |
| 1–2 | don't apply — fix until moves-only | `terraform state push backups/<phase>.tfstate` restores the previous state; the cloud was never mutated |
| 3 | don't apply | re-import into the old root from the backup |

Bucket versioning gives a second, independent recovery path for every state write.

## 6. Per-apply checklist

- [ ] state backup taken and uploaded
- [ ] `terraform plan -out=tfplan -detailed-exitcode` → moves/imports only
- [ ] `jq` actions check prints `["no-op"]` (or `["import"]` in Phase 0/3)
- [ ] no `-target` in the command
- [ ] apply · `terraform plan` → "No changes."
- [ ] `https://app.lyftrr.com/` and `https://api.lyftrr.com/health` → 200
- [ ] commit + one line in `prod-migration-progress.md`

## 7. Effort and order

| Phase | Effort | Downtime | Do it? |
|---|---|---|---|
| 0 — converge + safety | ½ day | none | **Yes, regardless** — fixes real drift, adds recovery |
| 1 — staging into module | 1 day | none | yes |
| 2 — prod + platform + edge | 1 day | none | yes |
| 3 — state split | ½–1 day | none | recommended (removes the shared-LB blast radius for good) |

Total ≈ 2.5–3.5 operator-days, all state-only. Freeze other Terraform changes for the window; the deploy pipeline and gcloud runtime changes (env vars, min-instances, night mode) are unaffected and may continue.

## 8. Risks and mitigations

| Risk | Mitigation |
|---|---|
| A module default differs from the root (e.g. a `lifecycle` line dropped) → plan shows in-place changes | the gate catches it; copy blocks verbatim, diff module vs. old root before planning |
| `for_each` key or index changes silently alter addresses | keep identical keys; `moved` supports indexed addresses; the gate catches any create/destroy pair |
| Provider inheritance inside modules | modules inherit the root `google` provider; pass `project_id`/`region` explicitly anyway |
| Someone changes infra with gcloud/console mid-refactor | announce a freeze window; runtime env/image/scaling are `ignore_changes` and stay safe |
| Operator error with `-target` or a stale lock | forbid `-target`; check lock age/holder before `force-unlock` (17-Aug lesson) |
| Prod night mode during Phase 2 | do Phase 2 with prod awake so the 200-check is meaningful; moves themselves are indifferent |

## 9. Execution record — 16 September 2026

| Step | Result |
|---|---|
| Bucket versioning | enabled on `lyftrr-terraform-state`; state backups `backups/phase0-…`, `phase1-pre-…`, `phase2-pre-…` |
| Phase 0 import | `1 to import, 0/0/0` → applied → **"No changes"**. Live Cloud Armor rules matched `cloud-armor.tf` exactly |
| Phase 1 (staging) | first plan flagged **3 in-place updates**: `template.scaling.max_instance_count` (staging 2 vs prod 5/3/3) — the gate working as intended; fixed by a per-service `max_instances` input. Second plan: 79 moves, `0/0/0` → applied → "No changes" |
| Phase 2 (prod) | 79 moves, `0/0/0` on the first plan → applied → "No changes"; `app`/`api` returned 200 before and after |
| Final state layout | `module.prod` 79 · `module.staging` 79 · root 52 (platform, edge, monitoring, buckets, cleanup) |
| Not done | Phase 3 state split (deliberately deferred: it changes operator commands and cross-root wiring; do it after the handover, staging root first). `prevent_destroy` tripwires: added on shared root resources only — the module is shared with staging, whose data stores must stay destroyable |
| Cleanup later | delete `moved-staging.tf` / `moved-prod.tf` once every operator has run a plan against the moved state |

**Lessons:** `lifecycle.ignore_changes = [scaling]` covers the *service-level* scaling block, not `template.scaling` — instance limits are real config and must be parameterised per environment. Display names, deletion protection and backup shape all differed between environments and had to become inputs; the mechanical gate (`actions == ["no-op"]`) caught every one before apply.
