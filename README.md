# Lyftrr

NX monorepo — Next.js frontend + Express backend + shared libs..

## Prerequisites

| Tool | Version |
|------|---------|
| Node.js | ≥ 20 LTS |
| npm | ≥ 10 (bundled with Node 20) |
| Docker Desktop | ≥ 4.x |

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

| Command | What it starts | URL |
|---------|---------------|-----|
| `npm run dev` | Frontend + Backend together | — |
| `npm run dev:frontend` | Frontend only | http://localhost:3000 |
| `npm run dev:backend` | Backend only | http://localhost:3001 |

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

| Name | Type | Value |
|------|------|-------|
| `SSH_PRIVATE_KEY` | Secret | Unencrypted private key for the deploy user |
| `DEPLOY_HOST` | Variable | VPS IP or hostname |
| `DEPLOY_USER` | Variable | SSH user on the VPS (e.g. `root`) |
| `DEPLOY_PATH` | Variable | Repo path on the VPS (e.g. `/root/lyftrr`) |
| `DEPLOY_SSH_PORT` | Variable | SSH port (optional, defaults to `22`) |

### Proxy / TLS

The VPS uses Caddy as a reverse proxy (started with `--profile proxy`):

Caddy routes by subdomain:

| Subdomain | Target |
|-----------|--------|
| `dev-app.lyftrr.ai` | frontend:3000 |
| `dev-api.lyftrr.ai` | backend:4000 |

| Mode | Caddyfile | When to use |
|------|-----------|-------------|
| IP only (HTTP :80) | `Caddyfile.ip` | Temporary — before DNS is pointed at the VPS |
| Domain + TLS | `Caddyfile.prod` | Once DNS is live, with Cloudflare Origin certs |

To switch to TLS, set `CADDYFILE=Caddyfile.prod` in `infra/.env` on the server and place Cloudflare Origin CA certs in `infra/caddy/certs/`. See `infra/.env.example` for full instructions.

### Manual deploy (from the VPS)

```bash
cd /root/lyftrr   # or wherever DEPLOY_PATH points
bash scripts/deploy-on-server.sh
```
