# Terraform — working rules for this directory

Read `README.md` here first (layout) and `docs/terraform-modularization-plan.md` (method + history).
These rules exist because each one was learned from a real incident or a real near-miss.

## Layout in one breath
- `modules/environment/` = one complete runtime environment. `environments.tf` instantiates it as
  `module.prod` and `module.staging` — **the only place per-environment values live**.
- Root = shared/prod-only: network, APIs + Artifact Registry, WIF/deployer, Cloud Armor, the shared load
  balancer (fed by module outputs), buckets, nightly cleanup job, monitoring.
- Change one env → `environments.tf`. Change how every env is built → the module. New env → one more
  `module` block + its host rules in `loadbalancer.tf`.

## Before ANY apply
0. Be on the branch with the **latest infrastructure code** — up-to-date `develop` (or `main` right after a
   release). The state knows every live resource; an older branch's code does not, so its plan proposes to
   **destroy** whatever was declared or imported later (secrets, service accounts, console changes brought in).
   A destroy you did not author = stale checkout. Pull; do not apply.
1. `terraform state pull > backup.tfstate` and copy to `gs://lyftrr-terraform-state/backups/`.
2. `terraform plan -out=tfplan` and **read it**. Expected for a config-only change: exactly what you changed,
   nothing else. Expected for a refactor: moves only.
3. Mechanical check for refactors:
   `terraform show -json tfplan | jq -r '[.resource_changes[].change.actions[]] | unique'` → must be `["no-op"]`.
4. Any `destroy` / `replace` touching production, the load balancer, Cloud SQL or Redis → **stop, second person**.
5. `terraform apply tfplan` (the file you read — never a fresh implicit plan).
6. `terraform plan` again → "No changes." Then `curl` app/api → 200.

## Never
- **Never `-target`.** A targeted staging Redis destroy walked the dependency graph into the *shared* forwarding
  rule and took production down for ~8 minutes (26-Aug-2026).
- Never destroy staging Redis or the composed secret versions to "save cost". Staging sleep = stop its SQL
  instance only (`gcloud sql instances patch lyftrr-staging-pg --activation-policy=NEVER`).
- Never `force-unlock` without checking the lock's age and holder — a live apply may be running.
- Never put a secret *value* in `.tf`, `.tfvars` or state-readable outputs. Containers only; values via
  `gcloud secrets versions add`.
- Never commit `*.tfplan`, `terraform.tfstate*` or `.terraform/`.

## What Terraform owns vs. what it ignores (this trips everyone)
- Cloud Run **image, container env, service-level `scaling`, client labels** are `ignore_changes` → the deploy
  pipeline and `gcloud run services update` own them. Change runtime env with gcloud on **both** AI services
  (`lyftrr-ai` and `lyftrr-ai-celery`); Terraform will not revert it, and will not show it as drift.
- `template.scaling` **min/max instance counts ARE Terraform-owned** (`min_instances` / `max_instances` in
  `environments.tf`). Night mode sets prod min to 0 with gcloud → plan shows drift until the morning wake
  restores min 1. Expected; do not "fix" it in code.
- Cloud SQL `activation_policy`: prod leaves it to the provider (night mode toggles it via gcloud → drift while
  asleep, expected); staging declares `NEVER` (asleep is its normal state).

## Gotchas with teeth
- Redeploying `lyftrr-ai-staging` while staging SQL is stopped fails with a PORT timeout and *empty* logs (the
  container hangs on the DB connect). Wake SQL, deploy, sleep it again.
- Cloud Run refuses a revision if a referenced secret has **no version**. New secret → add a version before
  wiring it into a service.
- Google-managed certificates stop renewing while DNS is Cloudflare-proxied (their validation needs A records
  pointing at the LB). The Cloudflare origin cert serves proxied traffic. **Remove the managed certs before
  ~10 Nov 2026** so an expired exact-match cert can never win SNI selection.
- The Cloud Armor policy (`lyftrr-cf-only`) allows only Cloudflare edge ranges on the LB. If Cloudflare publishes
  new ranges, add them and apply — a stale list fails **closed**.
- `prevent_destroy` tripwires sit on the LB address + forwarding rule, WIF pool, Artifact Registry and VPC. A plan
  that would destroy them fails on purpose. Do not remove the lifecycle block to "get past" it.
- `moved-*.tf` are the record of the 16-Sep-2026 modularisation; inert. Delete only after every operator has
  planned against the moved state.

## State
- Backend: GCS `lyftrr-terraform-state`, prefix `prod` (prod + staging in one state today — Phase 3 of the plan
  splits them). Object versioning is on; backups under `backups/`.
- Rollback of a bad *state* change (never a cloud change): `terraform state push <backup>`.
