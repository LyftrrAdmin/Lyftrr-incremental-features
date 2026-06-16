# Lyftrr

NX monorepo — Next.js frontend + Express backend + shared libs..

## Documentation

| Doc | Description |
|-----|-------------|
| [Architecture improvements & future direction](docs/improvements.md) | BullMQ / AI service decisions, role taxonomy, movement rules, fallbacks |
| [Skills, roles & trajectories data model](docs/data-model-skills-roles-trajectories.md) | What contains what; skills ↔ roles ↔ catalog containment and target alignment |
| [Reputation & reliability data model](docs/data-model-reputation-reliability.md) | Bidirectional reputation + reliability for Risers and Lifters; `user_reputation`, `session_feedback`, decision-time history |
| [Lifter matching / recommendation engine](docs/data-model-lifter-matching.md) | Exact-first skill matching + taxonomy journey fit + reputation overlay; phased to embeddings (v1.1) and factorization (v2) |
| [Proposal gap analysis: trajectory intelligence](docs/proposal-gap-analysis.md) | Client KB/User-Intelligence proposal vs existing design; scoped delta — model promotion, user skill proficiency, adaptive baseline questionnaire, milestone→outcome, derived readiness |
| [Role profiles, skill mapping & user proficiency](docs/data-model-role-profiles-and-proficiency.md) | Gap 1+2 design: unified skill model across role profiles ↔ trajectories ↔ users; rich role promotion + `user_skills` proficiency + derived readiness |
| [Adaptive baseline questionnaire](docs/adaptive-baseline-questionnaire.md) | Gap 3 (frozen): grounded LLM QnA chatbot; BARS self-rating with `(skill × domain)` anchors; skip-known loop; seeds `user_skills` → readiness/router/roadmap |
| [Milestone outcomes + trackable activities](docs/data-model-milestone-outcomes-activities.md) | Gap 4: milestone→skill outcome + activities (formalized from `recommended_actions`, skill-tagged); cached per catalog trajectory; new `trajectory_activities`; readiness via per-skill rollup |
| [Implementation methodology & sequence](docs/implementation-methodology-and-sequence.md) | Build guide: foundation-first principles + dependency-ordered phases (P0 taxonomy/skills → P1 baseline/readiness → P2 activities → P3 reputation ∥ → P4 matching → P5 enhancements) |

---

| Tool           | Version                     |
| -------------- | --------------------------- |
| Node.js        | ≥ 20 LTS                    |
| npm            | ≥ 10 (bundled with Node 20) |
| Docker Desktop | ≥ 4.x                       |

---

## Local Development

### 1. Install dependencies

```bash
npm install
```

### 2. Start infrastructure (Postgres + Redis)

```bash
docker compose -f infra/docker-compose.local.yml up -d
```

### 3. Configure environment variables

```bash
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env.local
```

Fill in your Clerk keys in both files. Get them from [dashboard.clerk.com](https://dashboard.clerk.com) → your app → API Keys.

### 4. Start apps

| Command                | What it starts              | URL                   |
| ---------------------- | --------------------------- | --------------------- |
| `npm run dev`          | Frontend + Backend together | —                     |
| `npm run dev:frontend` | Frontend only               | http://localhost:3000 |
| `npm run dev:backend`  | Backend only                | http://localhost:3001 |

### Verify backend is up

```bash
curl http://localhost:3001/health
# {"status":"ok","timestamp":"..."}
```

### Stop infrastructure

```bash
docker compose -f infra/docker-compose.local.yml down
```

---

## Database changes

Never run SQL directly. All schema changes must go through Drizzle migrations.

Migrations run automatically when the backend starts — no manual step needed.

**Trajectory + AI catalog:** App tables (`riser_trajectories`, etc.) live in the same database as `DATABASE_URL`. The AI service may apply additional DDL under [`infra/sql/`](infra/sql/) (e.g. `career_trajectories` catalog). If one Postgres hosts both, apply Drizzle migrations first, then infra SQL in the order documented in [`infra/local-deploy.sh`](infra/local-deploy.sh). Redis: BullMQ (backend trajectory jobs) and Celery (AI RAG jobs) should use distinct DB indexes or instances in production to avoid key collisions.

**Trajectory SSE:** Generation uses Redis channel `trajectory:events:{internalUserId}`; live PATCH updates use `trajectory:updates:{internalUserId}`. Behind a reverse proxy, disable response buffering (`X-Accel-Buffering: no` for nginx; Caddy and many ALBs stream by default), keep idle timeouts above the server’s SSE ping interval (`TRAJECTORY_SSE_PING_MS` in backend config), and expect clients to reconnect with `Last-Event-ID` strategy if you add it later—the API currently sends comment heartbeats (`: ping`) only.

**Trajectory backlog:** Move the generating screen from status polling to `EventSource` on `/api/trajectory/events` (and `/updates` after edits). US7 (in-app “trajectory updated” surface) stays a separate epic in `specs/006-*` — do not fold into the BFF tables without an explicit product decision.

With AI + Postgres configured, path generation uses **lexical** ``fetch_trajectory_search`` over ``career_trajectories`` plus **dense** pgvector candidates when ``LLM_EMBEDDING_PROVIDER`` is not ``mock``. Milestones load from the selected catalog row’s ``document.stages`` via ``POST /internal/trajectory/generate-milestones`` (falls back to a local stub if the row has no stages or AI is offline).

To create a new migration after editing schema files:

```bash
# 1. Edit files in apps/backend/src/db/schema/
# 2. Generate the migration file
cd apps/backend && npx drizzle-kit generate
# 3. Restart the backend — migration applies on startup
```

---

## Tests, lint, type-check

```bash
npm run test                          # all tests
npx nx test backend                   # backend only
npx nx test frontend                  # frontend only
npm run lint                          # all lint
npx nx run-many --target=type-check   # type-check all
```

---

## Deployment

Deployment targets the `develop` branch on a VPS via GitHub Actions.

### How it works

1. Push to `develop` (or merge a PR into it)
2. GitHub Actions runs CI — `build` + `lint` across all apps
3. On success, deploys to the VPS over SSH:
   - SSHes into the server
   - Runs `scripts/deploy-on-server.sh` which pulls the latest `develop` and restarts containers via `docker compose`

### Required GitHub repository secrets / variables

Go to **Settings → Secrets and variables → Actions** and add:

| Name              | Type     | Value                                       |
| ----------------- | -------- | ------------------------------------------- |
| `SSH_PRIVATE_KEY` | Secret   | Unencrypted private key for the deploy user |
| `DEPLOY_HOST`     | Variable | VPS IP or hostname                          |
| `DEPLOY_USER`     | Variable | SSH user on the VPS (e.g. `root`)           |
| `DEPLOY_PATH`     | Variable | Repo path on the VPS (e.g. `/root/lyftrr`)  |
| `DEPLOY_SSH_PORT` | Variable | SSH port (optional, defaults to `22`)       |

### Proxy / TLS

The VPS uses Caddy as a reverse proxy (started with `--profile proxy`):

Caddy routes by subdomain:

| Subdomain           | Target        |
| ------------------- | ------------- |
| `dev-app.lyftrr.ai` | frontend:3000 |
| `dev-api.lyftrr.ai` | backend:4000  |

| Mode               | Caddyfile        | When to use                                    |
| ------------------ | ---------------- | ---------------------------------------------- |
| IP only (HTTP :80) | `Caddyfile.ip`   | Temporary — before DNS is pointed at the VPS   |
| Domain + TLS       | `Caddyfile.prod` | Once DNS is live, with Cloudflare Origin certs |

To switch to TLS, set `CADDYFILE=Caddyfile.prod` in `infra/.env` on the server and place Cloudflare Origin CA certs in `infra/caddy/certs/`. See `infra/.env.example` for full instructions.

### Manual deploy (from the VPS)

```bash
cd /root/lyftrr   # or wherever DEPLOY_PATH points
bash scripts/deploy-on-server.sh
```

