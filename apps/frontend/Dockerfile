FROM node:20-alpine AS deps
WORKDIR /repo

# Copy monorepo manifests + workspace config for dependency resolution
COPY package.json package-lock.json* ./
COPY libs ./libs
COPY apps/frontend ./apps/frontend

# Install from root — creates node_modules/@lyftrr/* workspace symlinks → libs/*
RUN npm ci --ignore-scripts

FROM node:20-alpine AS builder
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /repo/node_modules ./node_modules
COPY libs ./libs
COPY apps/frontend ./apps/frontend

ARG NEXT_PUBLIC_BACKEND_URL
ENV NEXT_PUBLIC_BACKEND_URL=$NEXT_PUBLIC_BACKEND_URL
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=$NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_CLERK_SIGN_IN_URL
ENV NEXT_PUBLIC_CLERK_SIGN_IN_URL=$NEXT_PUBLIC_CLERK_SIGN_IN_URL
ARG NEXT_PUBLIC_CLERK_SIGN_UP_URL
ENV NEXT_PUBLIC_CLERK_SIGN_UP_URL=$NEXT_PUBLIC_CLERK_SIGN_UP_URL
ARG NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL
ENV NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=$NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL
ARG NEXT_PUBLIC_RAZORPAY_KEY_ID
ENV NEXT_PUBLIC_RAZORPAY_KEY_ID=$NEXT_PUBLIC_RAZORPAY_KEY_ID
# Phone sign-in/registration (MSG91). The default lives on the ARG itself, not just
# docker-compose's args — deploy-staging.yml/deploy-prod.yml build this image via
# plain `docker build --build-arg` (no compose) and don't pass this one, so without
# a Dockerfile-level default it would come through as an empty string, which fails
# config.ts's z.enum(['true','false']).parse() at build time (default() only rescues
# undefined, not an explicitly-empty value) and breaks the build outright.
ARG NEXT_PUBLIC_ENABLE_PHONE_LOGIN=true
ENV NEXT_PUBLIC_ENABLE_PHONE_LOGIN=$NEXT_PUBLIC_ENABLE_PHONE_LOGIN

WORKDIR /repo/apps/frontend
RUN npm run build

# Standalone output nests the app under apps/<workspace>/ when Next lives in a monorepo (see .next/standalone/apps/frontend/server.js).
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Monorepo standalone: Next.js preserves the directory structure from outputFileTracingRoot,
# so server.js lands at apps/frontend/server.js — static and public must match that path.
COPY --from=builder /repo/apps/frontend/.next/standalone ./
COPY --from=builder /repo/apps/frontend/.next/static ./apps/frontend/.next/static
COPY --from=builder /repo/apps/frontend/public ./apps/frontend/public

EXPOSE 3000
CMD ["node", "apps/frontend/server.js"]
