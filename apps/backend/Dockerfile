FROM node:20-alpine AS builder
WORKDIR /repo

# Copy monorepo manifests + nx config for workspace + build resolution
COPY package.json package-lock.json* tsconfig.base.json nx.json ./
COPY libs ./libs
COPY apps/backend ./apps/backend

# Install from root — creates node_modules/@lyftrr/* workspace symlinks → libs/*
RUN npm ci --ignore-scripts

# Build libs first (outputs compiled JS to dist/libs/*). Nx daemon is unreliable inside Docker.
ENV NX_DAEMON=false
RUN npx nx run-many -t build --projects=types,auth,constants --skip-nx-cache \
  && test -d dist/libs/types && test -d dist/libs/auth && test -d dist/libs/constants

# Build backend (tsc resolves @lyftrr/* via tsconfig paths → libs/*/src/*.ts)
# tsc does not emit .sql — Drizzle needs migration files at runtime.
WORKDIR /repo/apps/backend
RUN npm run build && cp -r src/db/migrations dist/db/migrations

# ---- Production stage ----
FROM node:20-alpine
WORKDIR /app

COPY apps/backend/package.json ./
RUN npm install --omit=dev

# Copy compiled backend
COPY --from=builder /repo/apps/backend/dist ./dist

# Copy compiled libs into node_modules so require('@lyftrr/*') resolves at runtime
COPY --from=builder /repo/dist/libs/types ./node_modules/@lyftrr/types
COPY --from=builder /repo/dist/libs/auth ./node_modules/@lyftrr/auth
COPY --from=builder /repo/dist/libs/constants ./node_modules/@lyftrr/constants

EXPOSE 4000
# One image, four entrypoints — override CMD per deployment target:
#   API (default):     node dist/index.js
#   Worker service:    node dist/worker-main.js                  (WORKERS_ENABLED=false on the API)
#   Migration job:     node dist/migrate.js                      (API runs RUN_MIGRATIONS_ON_BOOT=false)
#   Nightly cleanup:   node dist/jobs/plan-selections-cleanup.js (API runs SCHEDULE_CLEANUP_ON_BOOT=false)
CMD ["node", "dist/index.js"]
