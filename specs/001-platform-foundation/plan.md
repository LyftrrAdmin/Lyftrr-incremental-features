# Implementation Plan: Platform Foundation

**Branch**: `001-platform-foundation` | **Date**: 2026-04-17 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/001-platform-foundation/spec.md`

---

## Summary

Establish the complete technical foundation for the LYFTRR platform: design token system with enforcement, config-driven navigation, shared layout shells, core UI primitives, full PostgreSQL database schema (8 tables with compliance constraints), shared monorepo libraries (`libs/types`, `libs/constants`, `libs/auth`), per-app Zod-validated config modules, Redis-backed rate limiting, globally-registered structured logging, and a GitHub Actions CI/CD pipeline. Every subsequent sprint builds on this layer — nothing here ships as user-visible functionality.

---

## Technical Context

**Language/Version**: TypeScript 5.x (frontend + backend + libs)
**Primary Dependencies**:
- Frontend: Next.js (App Router), React 19, Tailwind 4, Zustand, React Query
- Backend: Express 4.x, pino + pino-http, rate-limiter-flexible, ioredis
- DB/ORM: PostgreSQL 16, Drizzle ORM, drizzle-kit
- Shared: Zod 3.x, NX workspace
- Auth: Clerk SDK (wrapped behind adapter interface)
- Linting: ESLint, Stylelint, custom rules

**Storage**: PostgreSQL (primary state), Redis (rate limit counters + BullMQ queues)
**Testing**: Vitest (unit + integration), Playwright (e2e — deferred to later sprints)
**Target Platform**: Google Cloud Run (backend), Vercel/VM (frontend), Cloud SQL (DB), Upstash Redis
**Project Type**: NX monorepo — web-service (backend) + web-application (frontend) + shared libraries
**Performance Goals**: CI pipeline ≤10 min end-to-end; DB migrations <30s on clean schema; API rate limit responses <10ms overhead
**Constraints**: All rate limit state in Redis (not in-process); no `process.env` outside `config.ts`; no direct Clerk imports outside `libs/auth`; no raw hex/px values outside token definitions
**Scale/Scope**: Sprint 1 foundation — no traffic yet; schema supports future 100k+ users

---

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Impact Over Revenue | ✅ Pass | Infrastructure sprint — no user-facing language to review |
| II. AI Enhances, Never Replaces | ✅ Pass | No AI features in this sprint |
| III. Three User Types | ✅ Pass | NavItem schema supports `riser \| lifter \| both \| all` roles |
| IV. Mobile-First, India-Optimised | ✅ Pass | AppShell responsive breakpoints specified; token system enables performance budgets |
| V. Config-Driven Navigation | ✅ Pass | FR-003/FR-004 mandate zero component changes for nav updates |
| VI. Global Design Tokens | ✅ Pass | FR-001/FR-002 + ESLint+Stylelint enforcement + SC-001 measurable |
| VII. Data Integrity via PostgreSQL+ORM | ✅ Pass | All schema via Drizzle Kit migrations; raw SQL only for audit_logs PostgreSQL trigger |
| VIII. Compliance-First (DPDP/GDPR/SOC2) | ✅ Pass | consent_records + audit_logs (append-only DB trigger) + no PII in logs |
| IX. Graceful Degradation | ✅ Pass | No external dependencies in this sprint beyond DB/Redis which are required infrastructure |
| X. Shared Type Contracts | ✅ Pass | FR-012: libs/types is single source of truth; duplication prohibited + SC-007 |
| XI. Background Job Design | ✅ Pass | No jobs in this sprint; BullMQ connection established but no workers |
| XII. Rate Limiting | ✅ Pass | FR-016/FR-017 + SC-005 automated test; per-route thresholds defined |
| XIII. Clean Code / Shallow Nesting | ✅ Pass | Config module pattern, single-responsibility libs, no inline magic literals |
| XIV. TDD (NON-NEGOTIABLE) | ✅ Pass | All components, middleware, config validation, and DB triggers require tests first |

**Post-Design Re-check**: All gates pass. No violations requiring justification in Complexity Tracking.

---

## Project Structure

### Documentation (this feature)

```text
specs/001-platform-foundation/
├── plan.md              # This file
├── research.md          # Phase 0: technology decisions
├── data-model.md        # Phase 1: DB schema, entity relationships
├── quickstart.md        # Phase 1: local dev setup
├── contracts/           # Phase 1: TypeScript interfaces & Zod schemas
│   ├── auth-adapter.ts
│   ├── nav-config.ts
│   ├── shared-types.ts
│   └── config-schema.ts
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

```text
apps/
├── frontend/
│   ├── src/
│   │   ├── config.ts                    # Zod-validated env config (FR-014)
│   │   ├── app/
│   │   │   └── globals.css              # CSS custom properties (design tokens)
│   │   ├── components/
│   │   │   ├── ui/                      # Button, Card, Badge, Avatar, Skeleton
│   │   │   └── layout/                  # AppShell, MobileShell
│   │   └── nav.config.ts                # Single nav config source (FR-003)
│   └── tailwind.config.ts               # @theme token mapping (Tailwind 4)
│
├── backend/
│   ├── src/
│   │   ├── config.ts                    # Zod-validated env config (FR-014)
│   │   ├── middleware/
│   │   │   ├── logging.ts               # pino-http global middleware (FR-018)
│   │   │   └── rate-limit.ts            # rate-limiter-flexible per-route (FR-016)
│   │   ├── db/
│   │   │   ├── schema/                  # Drizzle table definitions
│   │   │   └── migrations/              # drizzle-kit generated SQL files
│   │   └── index.ts                     # Express app entry — registers all middleware
│   └── drizzle.config.ts
│
libs/
├── types/
│   └── src/
│       └── index.ts                     # All shared TS types + Zod schemas (FR-012)
├── constants/
│   └── src/
│       └── index.ts                     # XP, levels, skills, session statuses (FR-013)
└── auth/
    └── src/
        ├── adapter.ts                   # AuthAdapter interface (FR-015)
        └── clerk.ts                     # Clerk implementation

.github/
└── workflows/
    ├── frontend.yml                     # lint + type-check + test + build
    └── backend.yml                      # lint + type-check + test + build
```

**Structure Decision**: NX monorepo with `apps/` and `libs/`. Frontend and backend are separate NX projects. Shared libraries (`libs/types`, `libs/constants`, `libs/auth`) are `@nx/js` TypeScript libraries with path aliases in `tsconfig.base.json`.

---

## Complexity Tracking

No constitution violations requiring justification. All decisions are within normal bounds for an NX monorepo foundation sprint.

---

## Implementation Phases

### Phase A: Shared Infrastructure (libs + config)

**Order**: libs must be built before apps consume them.

1. Create `libs/types` NX library — shared Zod schemas + TS types
2. Create `libs/constants` NX library — all shared constants
3. Create `libs/auth` NX library — AuthAdapter interface + Clerk implementation
4. Create `apps/backend/src/config.ts` — Zod env validation
5. Create `apps/frontend/src/config.ts` — Zod env validation
6. Add ESLint rule blocking `process.env` outside `config.ts`
7. Add ESLint rule blocking direct Clerk SDK imports outside `libs/auth`

### Phase B: Database Schema

**Order**: migrations must run before any integration tests.

1. Configure `drizzle.config.ts` for backend
2. Write Drizzle schema files for all 8 tables (see `data-model.md`)
3. Run `drizzle-kit generate` to produce migration SQL
4. Write raw SQL migration for `audit_logs` PostgreSQL trigger (append-only)
5. Integration test: run all migrations on clean DB, verify 8 tables + constraints

### Phase C: Backend Middleware

**Order**: middleware registered before route handlers.

1. Install `pino` + `pino-http`; write `src/middleware/logging.ts`
2. Install `rate-limiter-flexible` + `ioredis`; write `src/middleware/rate-limit.ts`
3. Register both in `src/index.ts` as global middleware
4. Integration tests: logging emits JSON per request; rate limiter returns 429 + Retry-After

### Phase D: Design Tokens + Tailwind 4

**Order**: tokens defined before components consume them.

1. Write CSS custom properties in `apps/frontend/src/app/globals.css`
2. Write Tailwind 4 `@theme` mapping in `tailwind.config.ts`
3. Configure Stylelint with `declaration-property-value-disallowed-list`
4. Configure ESLint with `no-restricted-syntax` for raw hex/px in JSX
5. Unit tests: linting rules catch violations; tokens resolve correct values

### Phase E: UI Components

**Order**: AppShell depends on tokens; primitives are independent.

1. Button — 3 variants, sizes, loading state; WCAG 2.1 AA
2. Card — token-based background, border-radius, hover elevation
3. Badge — 5 colour variants from design tokens
4. Avatar — image with initials fallback
5. Skeleton — animated placeholder
6. AppShell — 3-column desktop layout (240px + flex + 300px)
7. MobileShell — single-column + bottom nav (68px)
8. NavItem rendering — reads from `nav.config.ts`, enforces role visibility
9. Responsive: test all 4 breakpoints (<600, 600-900, 901-1200, >1200)

### Phase F: CI/CD

1. Write `.github/workflows/backend.yml`
2. Write `.github/workflows/frontend.yml`
3. Verify both complete within 10 minutes

---

## Key Decisions (cross-reference research.md)

| Area | Decision | Reference |
|------|----------|-----------|
| Logging | pino + pino-http | research.md § Decision 1 |
| Rate limiting | rate-limiter-flexible + Redis | research.md § Decision 2 |
| Token enforcement | ESLint no-restricted-syntax + Stylelint | research.md § Decision 3 |
| Migrations | Drizzle Kit + raw SQL trigger | research.md § Decision 4 |
| Shared libs | NX @nx/js library generator | research.md § Decision 5 |
| Tailwind tokens | CSS custom properties + @theme | research.md § Decision 6 |
| Auth abstraction | Interface-first AuthAdapter | research.md § Decision 7 |
| Config validation | Zod schema.parse(process.env) | research.md § Decision 8 |

---

## Test Strategy

All tests follow TDD (Red-Green-Refactor per Constitution Principle XIV).

| Layer | Tool | Coverage Target |
|-------|------|-----------------|
| Backend unit (config, middleware, schema) | Vitest | ≥80% line |
| Frontend unit (components, config) | Vitest + React Testing Library | ≥70% non-UI logic |
| DB integration (migrations, trigger) | Vitest + testcontainers (PostgreSQL) | All 8 tables + trigger |
| Rate limit integration | Vitest + supertest | All route categories |
| Lint rules | ESLint/Stylelint programmatic test | Violation detection |

---

## Definition of Done

- [ ] All 8 DB tables exist with correct constraints on fresh migration
- [ ] `audit_logs` trigger rejects UPDATE/DELETE (DB-level)
- [ ] Rate limiter returns 429 + Retry-After for all route categories
- [ ] Every backend request emits structured JSON log with req ID, method, path, status, duration
- [ ] ESLint/Stylelint rules catch raw hex/px/font literals and fail CI
- [ ] `process.env` access outside `config.ts` fails ESLint
- [ ] Direct Clerk SDK imports outside `libs/auth` fail ESLint
- [ ] Adding a nav item to `nav.config.ts` renders correctly without component changes
- [ ] AppShell renders 3-column on >900px and single-column on <600px
- [ ] All UI primitives pass WCAG 2.1 AA audit
- [ ] GitHub Actions CI completes lint + type-check + test + build in ≤10 min on every PR
- [ ] Backend test coverage ≥80%, frontend non-UI ≥70%
