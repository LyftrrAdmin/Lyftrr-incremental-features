# Quickstart: Platform Foundation

**Feature**: 001-platform-foundation | **Date**: 2026-04-17

This guide gets a developer running the Sprint 1 foundation stack locally in under 15 minutes.

---

## Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Node.js | ≥20 LTS | `nvm install 20` |
| npm | ≥10 | bundled with Node 20 |
| Docker Desktop | ≥4.x | https://www.docker.com/products/docker-desktop |
| NX CLI | auto via npx | `npx nx --version` |

---

## 1. Clone and install

```bash
git clone <repo-url> lyftrr-mono-repo
cd lyftrr-mono-repo
npm install
```

---

## 2. Start infrastructure

The `infra/` directory includes **`docker-compose.local.yml`**, a minimal Postgres + Redis stack for local dev (ports 5432 / 6379). The main `docker-compose.yml` uses Compose **profiles** (`web`, `ai`, `ai-db`, `proxy`); see comments at the top of that file.

```bash
# Start PostgreSQL (port 5432) and Redis (port 6379)
docker compose -f infra/docker-compose.local.yml up -d

# Verify containers are running
docker compose -f infra/docker-compose.local.yml ps
```

Expected output:
```
NAME        STATUS    PORTS
postgres    running   0.0.0.0:5432->5432/tcp
redis       running   0.0.0.0:6379->6379/tcp
```

---

## 3. Configure environment

### Backend

```bash
cp apps/backend/.env.example apps/backend/.env
```

Edit `apps/backend/.env`:

```env
DATABASE_URL=postgresql://lyftrr:lyftrr@localhost:5432/lyftrr_dev
REDIS_URL=redis://localhost:6379
CLERK_SECRET_KEY=sk_test_<your-clerk-secret-key>
CLERK_PUBLISHABLE_KEY=pk_test_<your-clerk-publishable-key>
PORT=3001
NODE_ENV=development
LOG_LEVEL=debug
```

### Frontend

```bash
cp apps/frontend/.env.example apps/frontend/.env.local
```

Edit `apps/frontend/.env.local`:

```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_<your-clerk-publishable-key>
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/dashboard
NEXT_PUBLIC_API_URL=http://localhost:3001
NODE_ENV=development
```

**Get Clerk keys**: Log in to [dashboard.clerk.com](https://dashboard.clerk.com), select your application, go to API Keys.

---

## 4. Run database migrations

```bash
# From repo root
cd apps/backend
npx drizzle-kit migrate

# Verify: should show 2 migrations applied
npx drizzle-kit status
```

Expected:
```
✓ 0000_volatile_frog_thor.sql           — applied
✓ 0002_audit_logs_append_only_trigger.sql — applied
```

If migrations fail: check `DATABASE_URL` is correct and PostgreSQL container is running (`docker compose ps`).

---

## 5. Start the dev servers

### All apps together

```bash
# From repo root
npm run dev
```

### Individual apps

```bash
# Backend only (port 3001)
npm run dev:backend

# Frontend only (port 3000)
npm run dev:frontend
```

---

## 6. Verify the foundation

### Backend health

```bash
curl http://localhost:3001/health
# Expected: {"status":"ok","timestamp":"..."}
```

### Rate limiting

```bash
# Send 6 auth requests quickly — 6th should return 429
for i in {1..6}; do
  curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3001/api/auth/test
done
# Expected: 200 200 200 200 200 429
```

### Structured logging

Backend logs should be JSON lines like:
```json
{"level":30,"time":1234567890,"reqId":"req-1","method":"GET","url":"/health","status":200,"responseTime":2}
```

### Frontend design tokens

Open http://localhost:3000 — the page background should be `#121212` (primary surface token).

---

## 7. Run tests

```bash
# All tests (from repo root)
npm run test

# Backend only
npx nx test backend

# Frontend only
npx nx test frontend

# Type-check all
npx nx run-many --target=type-check

# Lint all
npx nx run-many --target=lint
```

Coverage reports are written to `coverage/` in each app directory.

---

## 8. NX project graph

```bash
npx nx graph
```

Opens a browser showing the dependency graph between `apps/frontend`, `apps/backend`, `libs/types`, `libs/constants`, and `libs/auth`.

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| `DATABASE_URL` connection refused | Run `docker compose -f infra/docker-compose.local.yml up -d` and wait 5s |
| `CLERK_SECRET_KEY` format error | Must start with `sk_test_` or `sk_live_` |
| Port 3001 already in use | `lsof -ti:3001 \| xargs kill` |
| Migrations fail with permission error | Ensure DB user has `CREATE TABLE` permission |
| `libs/types` not found | Run `npm install` then `npx nx build types` |
| ESLint `process.env` error | Import from `config.ts` instead of reading `process.env` directly |

---

## Environment Variable Reference

| Variable | App | Required | Description |
|----------|-----|----------|-------------|
| `DATABASE_URL` | Backend | Yes | PostgreSQL connection string |
| `REDIS_URL` | Backend | Yes | Redis connection string |
| `CLERK_SECRET_KEY` | Backend | Yes | Clerk server-side secret |
| `CLERK_PUBLISHABLE_KEY` | Backend | Yes | Clerk publishable key |
| `PORT` | Backend | No (default 3001) | HTTP server port |
| `LOG_LEVEL` | Backend | No (default info) | pino log level |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Frontend | Yes | Clerk publishable key |
| `NEXT_PUBLIC_API_URL` | Frontend | No (default http://localhost:3001) | Backend API base URL |
