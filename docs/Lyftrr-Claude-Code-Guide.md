# Operating Lyftrr Infrastructure with Claude Code — a practical guide

> **Version 1.0 · 16 September 2026 · For the client engineering / operations team**
> Companion to the *Infrastructure KT Manual* (the recipes) and the *Infrastructure Handover* (the inventory).
> This guide shows how to get the same results with **Claude Code** — the AI assistant that runs in your terminal
> or IDE, reads this repository, and executes the commands with your approval.

---

## 1. Why this works here

The repository carries two context files that Claude Code reads automatically:

| File | Read when | Contains |
|---|---|---|
| `CLAUDE.md` (repo root) | every session in this repo | environments, release flow, what owns what, **hard rules**, everyday commands, lessons already learned |
| `infra/terraform/CLAUDE.md` | when working under `infra/terraform` | the Terraform layout, the pre-apply checklist, the never-list |

So Claude does not start from zero. Ask it to wake staging, change a setting on the AI service, or read a
Terraform plan, and it already knows *how this team does it* — including what not to do. The files contain no
credentials, only where credentials live.

## 2. Setup (≈10 minutes)

1. **Tools on your machine:** `git`, the Google Cloud SDK (`gcloud`), Terraform ≥ 1.12 (only for infra-shape
   changes), and Node.js (for the Claude Code CLI). SSH access to the dev VPS if you will operate dev.
2. **Access** (KT Manual, section 2 — *Access & tooling for a new operator*): GCP project `lyftrr-492808` (Editor for day-to-day ops), the GitHub repository,
   Cloudflare, Langfuse. Then `gcloud auth login && gcloud config set project lyftrr-492808`.
3. **Install Claude Code:** `npm install -g @anthropic-ai/claude-code` (or use the VS Code / JetBrains extension or
   desktop app). Start it inside the repo: `cd lyftrr && claude`, and sign in when prompted.
4. **Confirm the context loaded** — ask: *"What are the hard rules for this repo?"* You should get the ten rules
   from `CLAUDE.md` back, in its words. If not, check you started Claude in the repository root.

## 3. How Claude behaves in this repo

Because of `CLAUDE.md`, Claude will:

- **Check before it claims.** It reads code, runs `gcloud … describe`, or reads logs, and tells you what it checked.
- **Look before it touches.** Read-only inspection first; for production, shared resources (load balancer,
  network), DNS, IAM or anything outward-facing it states the exact change and **asks for a go**.
- **Never print a credential.** Secret Manager values and server `.env` contents are redacted; it pipes secrets
  rather than pasting them.
- **Report honestly.** Failed output verbatim, skipped steps named, "done" only after a real check.
- **Refuse the known foot-guns** — `terraform -target`, destroying staging Redis, full Redis flush, setting an AI
  variable on only one of the two AI services — and explain why.

You stay in control: Claude Code asks permission before running commands and shows you each one. Read them.

## 4. Three prompt habits that get the best results

| Habit | Instead of… | Say… |
|---|---|---|
| **Scope it** | "fix staging" | "Staging deploy failed at the migration step — check whether the staging SQL instance is asleep and tell me before changing anything." |
| **Ask it to verify** | "is prod healthy?" | "Check prod health: hit the app and api URLs, list the latest Cloud Run revisions and any ERROR logs in the last hour. Show what you ran." |
| **Plan before apply** | "apply the terraform" | "Run `terraform plan`, explain every line that isn't 'No changes', and stop. I'll tell you whether to apply." |

Add *"read-only"* when you only want information, and *"one step at a time — wait for my go between steps"* for
anything on production.

## 5. Example prompts by task

Each group names the KT Manual sections it maps to, so you can read the manual recipe and the Claude prompt
side by side. Copy a prompt as-is or adapt it.

### Orientation
*KT Manual: 1 — The three environments · 10 — Quick reference*

| You say | Claude does | You get |
|---|---|---|
| "Give me a 2-minute tour of this infra: environments, what runs where, how a deploy happens." | reads `CLAUDE.md` + docs | the environment table, service list, release flow |
| "Where does the Postmark token live and which services read it?" | reads the handover / runbook, may run `gcloud secrets describe` | secret name, consumers — never the value |
| "What changed in infra in the last two weeks?" | reads `docs/prod-migration-progress.md` + `git log -- infra/` | a dated summary |

### Health & deploys
*KT Manual: 3 — Production · 6.1 — Deploy a release to Production · 6.2 — Roll back a bad production deploy*

| You say | Claude does | You get |
|---|---|---|
| "Check prod health and the last deploy. Read-only." | `curl` app/api, `gcloud run revisions list`, error logs | 200/200, current revisions per service, any errors |
| "The last prod deploy went out 10 minutes ago and users report 500s on the API. Triage, don't change anything yet." | error logs on `lyftrr-api`, revision diff, the first-five-minutes triage table (KT Manual, section 7) | a diagnosis and the rollback command ready |
| "Roll `lyftrr-api` back to the previous revision." | lists revisions, **confirms the target with you**, then `update-traffic` | traffic moved, health re-checked; reminder that migrations are not undone |
| "Promote develop to staging and run the smoke checks." | reminds you to wake staging SQL first, then guides/triggers the manual workflow | staging on the new build, 200s |

### Staging & night mode
*KT Manual: 4.2 — Sleeping and waking Staging · 6.3 — Production night mode and wake · 6.4 — Wake Staging for a test cycle*

| You say | Claude does | You get |
|---|---|---|
| "Wake staging for a test window." | `gcloud sql instances patch lyftrr-staging-pg --activation-policy=ALWAYS` | RUNNABLE in 3–5 min |
| "Put staging back to sleep." | SQL → `NEVER` **and nothing else** (it will not touch Redis) | done, with the 26-Aug reason if you ask |
| "Run prod night mode." / "Wake prod." | the 4-service min-instances loop, SQL, the two alert policies — in the right order | commands shown, then health check on wake |

### Configuration
*KT Manual: 6.5 — Change a runtime setting on a Cloud Run service · 6.6 — Rotate a secret*

| You say | Claude does | You get |
|---|---|---|
| "Set `ROLE_SYNTHESIS_TIMEOUT_SECONDS=18` on the AI service in prod." | insists on **both** `lyftrr-ai` and `lyftrr-ai-celery`, warns it must stay below the backend's 20 s, shows the two `gcloud run services update` commands, waits for go | new revisions, `describe` proving the value |
| "We're switching the Gemini model — what has to change and where?" | explains model + `GOOGLE_CLOUD_LOCATION` move together, lists env on 4 services + `environments.tf` bake + dev `.env` | a checklist before anything is touched |
| "Rotate the Clerk webhook secret." | `printf … \| gcloud secrets versions add …` pattern, then a new revision on the consuming service | rotated, without the value ever appearing in the chat |
| "Add a new secret `foo-api-key` for the API." | Terraform secret container (`environments.tf` secrets map) → plan → add a **version** before wiring it (Cloud Run refuses empty secrets) | the right order, no failed revision |

### Terraform
*KT Manual: 6.14 — Change the infrastructure itself (Terraform) · plus the rules in `infra/terraform/CLAUDE.md`*

| You say | Claude does | You get |
|---|---|---|
| "Run terraform plan and tell me if it's safe. Don't apply." | `terraform plan -out=tfplan`, reads it, applies the jq gate for refactors | "No changes" or an explained diff |
| "Raise the prod API max instances to 8 for Saturday's event, and revert Monday." | edits `max_instances.api` in `environments.tf`, plan shows exactly 1 change, asks for go; reminds you `-target` is forbidden | applied, reminder scheduled in your notes |
| "Someone ran a plan and it wants to *create* a resource that already exists in GCP." | recognises the import case, writes an `import {}` block, plan shows `1 to import` | imported, converged — no 409 |
| "Add a QA environment." | one more `module` block + host rules; explains the state-split plan (Phase 3) | a reviewed plan, not a surprise |

### Data & caches
*KT Manual: 6.7 — Run database migrations by hand · plus `CLAUDE.md` hard rule 8 (never full-flush Redis)*

| You say | Claude does | You get |
|---|---|---|
| "Run the prod migrations by hand." | `gcloud run jobs execute lyftrr-migrate --wait`, then `lyftrr-ai-migrate` | job logs, exit status |
| "We deployed a change to milestone derivation — clear the cache." | purges **only** `lyftrr:deriv:*` (and `lyftrr:actions:*`), counts first, keeps `bars`/`ragjob`; on prod, via a one-off job inside the VPC | before/after key counts |
| "Bring up an empty database for a DR test." | historical migration checkpoints (55P04), then the skills seed | the sequence, not a single failing run |

### Observability
*KT Manual: 6.8 — Read logs · 6.9 — Inspect an AI request (trace) · 6.10 — Check background queues · 7 — Monitoring & alerts*

| You say | Claude does | You get |
|---|---|---|
| "Which Gemini model actually answered the last 20 AI calls in prod?" | queries Langfuse (Environment = production), reads `providedModelName` | a count per model — shows whether the fallback fired |
| "The uptime alert fired at 02:10. Was that night mode?" | checks min-instances / SQL state, alert policy status | yes/no with evidence |
| "Show me the API's errors from the last hour, grouped." | `gcloud logging read … severity>=ERROR`, groups by message | a short table |

### Dev VPS
*KT Manual: 5 — Dev (Hostinger VPS, Docker Compose)*

| You say | Claude does | You get |
|---|---|---|
| "The dev deploy failed with 'Repository not found'." | checks the deploy key on the VPS (`ssh -T git@github-lyftrr`) and the repo's Deploy keys | the fix, or the exact thing to check in GitHub |
| "Enable `TRAJECTORY_ACTION_AUTHORING_ENABLED` on dev." | edits `apps/AI/.env` on the VPS, `--force-recreate` ai + ai-celery, verifies the value **inside** the container | proof from the running container |
| "Show me what's running on the dev VPS." | `docker compose ps`, recent logs | status per container |

### Documentation
*KT Manual: 10 — Quick reference (related documents)*

| You say | Claude does | You get |
|---|---|---|
| "Update the handover doc: we changed X." | edits the `.md`, regenerates the PDF, small commit | consistent docs |
| "Write the team a short note about today's change." | English, factual, no credentials | a paste-ready message |

## 6. A short sample session

```
You:    Staging deploy failed at the migration step. Check before changing anything.
Claude: The staging SQL instance is STOPPED (activation policy NEVER) — the migrate job cannot connect.
        Read-only so far. To proceed I'd run:
          gcloud sql instances patch lyftrr-staging-pg --activation-policy=ALWAYS
        then re-run the "Deploy staging" workflow, then put SQL back to NEVER. Go ahead?
You:    Yes, and sleep it after the smoke passes.
Claude: SQL is RUNNABLE (3m40s). Re-run the workflow now — I'll watch. … Smoke: staging 200, api-staging 200.
        SQL back to NEVER. Nothing else was touched (Redis stays up by rule).
```

## 7. Do / Don't

**Do**
- Start Claude in the repository root so both context files load.
- Read every command before approving it; ask "why that flag?" if unsure — it will explain from `CLAUDE.md`.
- Ask for read-only diagnosis first, changes second, verification third.
- Keep production changes to business hours and ask for the health check at the end.
- Tell Claude when something in the docs is out of date — ask it to fix the `.md` and regenerate the PDF.

**Don't**
- Don't paste secret values into the chat. Claude redacts, but the safest secret is one it never sees.
- Don't ask it to "just make the plan apply" — if the plan shows a destroy on prod, the gate is doing its job.
- Don't override the rules in a prompt ("use -target this once"). They exist because each one cost an outage.
- Don't run `terraform apply` from two laptops at once; check the state lock's age and owner before any
  `force-unlock`.

## 8. When Claude is unsure — where it (and you) should look

| Question | Document |
|---|---|
| How do I do X, step by step? | `docs/Lyftrr-Infrastructure-KT-Manual.md` |
| What exists and where do credentials live? | `docs/Lyftrr-Infrastructure-Handover.md` |
| Which secret feeds which service; manual deploy pattern | `docs/prod-secrets-runbook.md` |
| Terraform layout and how to change it safely | `infra/terraform/README.md`, `docs/terraform-modularization-plan.md` |
| Why is it built this way? | `docs/production-architecture-gcp.md`, `docs/current-architecture-asbuilt.md` |
| What was decided when? | `docs/prod-migration-progress.md` |
