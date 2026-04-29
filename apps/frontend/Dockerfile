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

COPY --from=deps /repo/node_modules ./node_modules
COPY libs ./libs
COPY apps/frontend ./apps/frontend

ARG NEXT_PUBLIC_BACKEND_URL
ENV NEXT_PUBLIC_BACKEND_URL=$NEXT_PUBLIC_BACKEND_URL
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

WORKDIR /repo/apps/frontend
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /repo/apps/frontend/public ./public
COPY --from=builder /repo/apps/frontend/.next/standalone ./
COPY --from=builder /repo/apps/frontend/.next/static ./.next/static

EXPOSE 3000
CMD ["node", "server.js"]
