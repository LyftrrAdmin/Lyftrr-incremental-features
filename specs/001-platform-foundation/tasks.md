# Tasks: Platform Foundation

**Input**: Design documents from `/specs/001-platform-foundation/`
**Branch**: `001-platform-foundation` | **Date**: 2026-04-17
**Prerequisites**: plan.md ✅ spec.md ✅ research.md ✅ data-model.md ✅ contracts/ ✅

**Note on tests**: Constitution Principle XIV (TDD) is NON-NEGOTIABLE. Test tasks are REQUIRED — they are written first and must fail before implementation begins. The Red-Green-Refactor cycle is mandatory for all tasks.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (US1–US7 maps to spec.md User Stories 1–7)

---

## Phase 1: Setup

**Purpose**: NX workspace configuration, dependency installation, shared path aliases.

- [X] T001 Install backend dependencies: `pino pino-http rate-limiter-flexible ioredis drizzle-orm drizzle-kit @types/node zod` in `apps/backend/package.json`
- [X] T002 [P] Install frontend dependencies: `stylelint stylelint-config-standard` + confirm Tailwind 4 is present in `apps/frontend/package.json`
- [X] T003 Generate `libs/types` NX library: `npx nx g @nx/js:library types --directory=libs/types --importPath=@lyftrr/types`
- [X] T004 [P] Generate `libs/constants` NX library: `npx nx g @nx/js:library constants --directory=libs/constants --importPath=@lyftrr/constants`
- [X] T005 [P] Generate `libs/auth` NX library: `npx nx g @nx/js:library auth --directory=libs/auth --importPath=@lyftrr/auth`
- [X] T006 Add path aliases to `tsconfig.base.json`: `@lyftrr/types`, `@lyftrr/constants`, `@lyftrr/auth` pointing to each lib's `src/index.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared libraries, per-app config modules, and ESLint enforcement rules. MUST complete before any user story implementation begins.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T007 Write `libs/types/src/index.ts` — all shared Zod schemas and TypeScript types per `contracts/shared-types.ts`: `UserTypeSchema`, `SessionStatusSchema`, `ConsentPurposeSchema`, `VerificationStatusSchema`, `UserSchema`, `ProfileSchema`, `SessionSchema`, `ConsentRecordSchema`, `VerificationStatusRecordSchema`, `ApiResponse<T>` wrapper
- [X] T008 [P] Write `libs/constants/src/index.ts` — all shared constants: XP thresholds per level, level names (Spark → Architect), badge definitions, session status values (mirror `SessionStatus` enum), skills taxonomy (50 skills for MVP), gamification rules (XP per action)
- [X] T009 Write `libs/auth/src/adapter.ts` — `AuthAdapter` interface + `StubAuthAdapter` class per `contracts/auth-adapter.ts`
- [X] T010 Write `libs/auth/src/clerk.ts` — `ClerkAuthAdapter` implementing `AuthAdapter`; uses Clerk SDK internally; no Clerk imports leak outside this file
- [X] T011 Write `libs/auth/src/index.ts` — re-export `AuthAdapter`, `StubAuthAdapter`, `ClerkAuthAdapter`, `AuthUser`, `Session`, `UserType`
- [X] T012 Write `apps/backend/src/config.ts` — `BackendConfigSchema.parse(process.env)` per `contracts/config-schema.ts`; exports single `config` object
- [X] T013 [P] Write `apps/frontend/src/config.ts` — `FrontendConfigSchema.parse(process.env)` per `contracts/config-schema.ts`; exports single `config` object
- [X] T014 Add ESLint `no-restricted-syntax` rule in `apps/backend/eslint.config.ts` blocking `process.env` access in all files except `**/config.ts`
- [X] T015 [P] Add ESLint `no-restricted-syntax` rule in `apps/frontend/eslint.config.ts` blocking `process.env` access in all files except `**/config.ts`
- [X] T016 Add ESLint `no-restricted-syntax` rule in `apps/backend/eslint.config.ts` blocking direct imports from `@clerk/*` outside `libs/auth/**`
- [X] T017 [P] Add ESLint `no-restricted-syntax` rule in `apps/frontend/eslint.config.ts` blocking direct imports from `@clerk/*` outside `libs/auth/**`
- [X] T018 Configure `vitest.config.ts` for `apps/backend` (environment: `node`, coverage threshold: 80%)
- [X] T019 [P] Configure `vitest.config.ts` for `apps/frontend` (environment: `jsdom`, coverage threshold: 70%)
- [X] T079 [P] Add ESLint rule in `apps/backend/eslint.config.ts` and `apps/frontend/eslint.config.ts` blocking local `interface` / `type` declarations that duplicate types already exported from `@lyftrr/types` — write a test in `apps/backend/src/__tests__/linting/no-type-duplication.test.ts` confirming the rule flags a local re-declaration of `User` and allows a re-export. *(Fixes SC-007: "verified by a shared-type linting rule")*

**Checkpoint**: Shared libs are importable by both apps. `config.ts` in each app validates env vars at startup. ESLint rules block `process.env` and direct Clerk imports. Testing frameworks configured.

---

## Phase 3: User Stories 5 & 6 — Data Structure + Privacy Compliance (Priority: P1)

**Goal (US5)**: All 8 core tables created via versioned Drizzle migrations, queryable on a fresh database.
**Goal (US6)**: Privacy compliance infrastructure (consent_records + append-only audit_logs trigger) in place before any personal data can be written.

**Independent Test (US5)**: Run `drizzle-kit migrate` on a clean database — all 8 tables exist with correct columns and foreign key constraints.
**Independent Test (US6)**: Insert an audit_log row; attempt UPDATE on that row — database raises exception. Insert a consent_record with all required fields — succeeds.

### Tests for US5 + US6 ⚠️ Write these first — they MUST FAIL before implementation

- [X] T020 [P] [US5] Write failing migration test: all 8 tables (`users`, `profiles`, `verification_status`, `sessions`, `consent_records`, `audit_logs`) exist after migration with correct column types in `apps/backend/src/db/__tests__/migrations.test.ts`
- [X] T021 [P] [US5] Write failing FK constraint test: deleting a user cascades to `profiles` and `consent_records`, and is rejected (`RESTRICT`) when session history exists in `apps/backend/src/db/__tests__/fk-constraints.test.ts`
- [X] T022 [P] [US6] Write failing audit trigger test: `INSERT` succeeds on `audit_logs`, subsequent `UPDATE` raises DB exception, `DELETE` raises DB exception in `apps/backend/src/db/__tests__/audit-trigger.test.ts`
- [X] T023 [P] [US6] Write failing consent record test: record with `user_id`, `purpose`, `privacy_notice_version`, `consent_given`, `timestamp` inserts successfully; attempt to insert without required fields fails NOT NULL constraint in `apps/backend/src/db/__tests__/consent-records.test.ts`
- [X] T080 [P] [US6] Write failing consent write-gate test: call user-creation service path WITHOUT a prior `consent_records` entry for `purpose: 'onboarding'` — expect `ConsentRequiredError` to be thrown; then insert consent first and confirm the user write proceeds in `apps/backend/src/services/__tests__/consent-write-gate.test.ts`. *(Fixes SC-004: "schema constraint tests that reject writes without valid consent")*

### Implementation for US5 + US6

- [X] T024 Write `apps/backend/drizzle.config.ts` — connection via `config.DATABASE_URL`, migrations dir `src/db/migrations`, schema dir `src/db/schema`
- [X] T025 Write `apps/backend/src/db/schema/enums.ts` — all `pgEnum` definitions: `userTypeEnum`, `sessionStatusEnum`, `consentPurposeEnum`, `verificationStatusEnum`, `auditActionEnum`
- [X] T026 Write `apps/backend/src/db/schema/users.ts` — `users` table per `data-model.md` (UUID PK, clerk_id unique, email unique, userType enum, org_id + enterprise_tier nullable B2B stubs, timestamps)
- [X] T027 [P] Write `apps/backend/src/db/schema/profiles.ts` — `profiles` table (user_id as PK + FK `onDelete: cascade`, all nullable fields, skills/goals as json arrays)
- [X] T028 [P] Write `apps/backend/src/db/schema/verification-status.ts` — `verification_status` table (user_id PK + FK `onDelete: cascade`, status enum default `pending`)
- [X] T029 [P] Write `apps/backend/src/db/schema/sessions.ts` — `sessions` table (UUID PK, riser_id + lifter_id FK `onDelete: restrict`, sessionStatus enum default `PENDING`)
- [X] T030 [P] Write `apps/backend/src/db/schema/consent-records.ts` — `consent_records` table (UUID PK, user_id FK `onDelete: cascade`, purpose enum, consent_given bool NOT NULL, privacy_notice_version NOT NULL, withdrawn_at nullable)
- [X] T031 [P] Write `apps/backend/src/db/schema/audit-logs.ts` — `audit_logs` table (UUID PK, actor_user_id FK `onDelete: set null`, action enum NOT NULL, entity_type NOT NULL, entity_id NOT NULL, metadata jsonb, created_at NOT NULL)
- [X] T032 Write `apps/backend/src/db/schema/index.ts` — re-export all table definitions and enums
- [X] T033 Run `drizzle-kit generate` to produce `apps/backend/src/db/migrations/0001_initial_schema.sql` (commit the generated file)
- [X] T034 Write `apps/backend/src/db/migrations/0002_audit_logs_trigger.sql` — raw SQL for `prevent_audit_log_modification()` function and `audit_logs_immutable` trigger per `data-model.md`
- [X] T035 Write `apps/backend/src/db/index.ts` — Drizzle client singleton initialised from `config.DATABASE_URL`; run `drizzle-kit migrate` and confirm all 8 tables + trigger exist
- [X] T081 [US6] Write `apps/backend/src/services/consent.service.ts` — export `requireConsent(db: DrizzleDB, userId: string, purpose: ConsentPurpose): Promise<void>` that queries `consent_records` for an active row (`consent_given = true AND withdrawn_at IS NULL`); throws `ConsentRequiredError` if not found; call this from the user-creation service path (Sprint 2 will wire profile updates). *(Fixes C1/SC-004 — application-layer write-gate enforcing Principle VIII)*

**Checkpoint**: `npm run test -- apps/backend/src/db/__tests__ apps/backend/src/services/__tests__` passes all 5 test files (T020–T023 + T080 now green). Fresh migration produces all 8 tables. Audit trigger rejects UPDATE/DELETE. Consent write-gate rejects user creation without prior onboarding consent.

---

## Phase 4: User Story 1 — Consistent Visual Identity (Priority: P1)

**Goal**: Complete design token system — CSS custom properties in one file, Tailwind 4 utility class mapping, and linting rules that catch raw values in IDE and fail CI.

**Independent Test**: A developer applies `bg-card` to a component background — it renders `#1c1c1e`. Applying a raw hex in a JSX `className` triggers an ESLint error. A raw hex in CSS triggers a Stylelint error.

### Tests for US1 ⚠️ Write these first — they MUST FAIL before implementation

- [X] T036 [P] [US1] Write failing ESLint rule test: raw hex `#121212` in JSX `className` is flagged as error; token reference `bg-base` is allowed in `apps/frontend/__tests__/linting/eslint-token-rule.test.ts`
- [X] T037 [P] [US1] Write failing Stylelint test: `color: #4ECDC4` in a CSS file is flagged; `color: var(--color-accent-cyan)` is allowed in `apps/frontend/__tests__/linting/stylelint-token-rule.test.ts`
- [X] T038 [P] [US1] Write failing token resolution test: CSS custom property `--color-card` resolves to `#1c1c1e`; Tailwind class `bg-card` maps to `var(--color-card)` in `apps/frontend/__tests__/tokens/token-values.test.ts`

### Implementation for US1

- [X] T039 Write `apps/frontend/src/app/globals.css` — all CSS custom properties under `:root`: backgrounds (`--color-base #121212`, `--color-card #1c1c1e`, `--color-elevated #2c2c2e`), accents (`--color-accent-cyan #4ECDC4`, `--color-accent-gold #f59e0b`, `--color-accent-green #22c55e`, `--color-accent-purple #a855f7`, `--color-accent-red #ef4444`), typography (`--font-display 'Montserrat'`, `--font-body 'Inter'`), spacing scale (4/8/12/16/24/32/48/64px), border-radius (4/8/12/16px, 50%)
- [X] T040 Write `apps/frontend/tailwind.config.ts` — Tailwind 4 `theme.extend` mapping each token to its CSS custom property: `bg-base`, `bg-card`, `bg-elevated`, `text-accent-cyan`, `rounded-card`, etc.
- [X] T041 Write `apps/frontend/.stylelintrc.json` — `declaration-property-value-disallowed-list` blocking raw hex values, raw px values for spacing, raw font family strings; allow only `var(--*)` references for those properties
- [X] T042 Extend `apps/frontend/eslint.config.ts` — `no-restricted-syntax` with AST selectors to flag raw hex strings and non-token px/rem literals in JSX `className` and `style` props

**Checkpoint**: `npx nx lint frontend` flags any raw value in component code. `npx nx test frontend -- --testPathPattern=linting` passes (T036–T037 green). All 30 design tokens resolve to correct brand values (T038 green).

---

## Phase 5: User Story 2 — Config-Driven Navigation (Priority: P1)

**Goal**: Navigation items fully driven by `nav.config.ts`. Adding, removing, or reordering items requires zero component changes. Role visibility enforced at render time.

**Independent Test**: Add a nav item with `roles: ['riser']` to `nav.config.ts` — it appears in sidebar for a Riser user and is absent for a Lifter user, with no component file changes.

### Tests for US2 ⚠️ Write these first — they MUST FAIL before implementation

- [X] T043 [P] [US2] Write failing test: nav item `roles: ['riser']` renders for Riser user, does not render for Lifter user in `apps/frontend/__tests__/nav/role-visibility.test.tsx`
- [X] T044 [P] [US2] Write failing test: `validateNavConfig` throws `Error` with descriptive message when an item references an invalid role in `apps/frontend/__tests__/nav/config-validation.test.ts`
- [X] T045 [P] [US2] Write failing test: nav item with `badge` property renders badge without any change to nav component files in `apps/frontend/__tests__/nav/badge-render.test.tsx`

### Implementation for US2

- [X] T046 Write `apps/frontend/src/nav.config.ts` — `NavConfig` type + `validateNavConfig` function per `contracts/nav-config.ts`; include sample items covering all roles for testing
- [X] T047 Write `apps/frontend/src/components/nav/NavItem.tsx` — renders a single nav item from config; accepts `item: NavItem` and `currentUserType: UserType`; returns `null` if user role not in `item.roles`
- [X] T048 [P] Write `apps/frontend/src/components/nav/Sidebar.tsx` — 240px desktop sidebar reading from `navConfig.sidebar`; filters items by current user's role
- [X] T049 [P] Write `apps/frontend/src/components/nav/BottomNav.tsx` — 68px mobile bottom bar reading from `navConfig.bottomNav`; same role filtering
- [X] T050 Call `validateNavConfig(navConfig)` in `apps/frontend/src/app/layout.tsx` at module load time — app fails fast on invalid role config rather than silently rendering incorrectly

**Checkpoint**: `npx nx test frontend -- --testPathPattern=nav` passes (T043–T045 green). Adding a nav item to `navConfig` and reloading renders it in correct nav position for correct roles — zero component changes.

---

## Phase 6: User Story 7 — Abuse-Resistant API Endpoints (Priority: P2)

**Goal**: Every Express endpoint protected by per-route Redis-backed rate limiting. Over-limit requests return HTTP 429 + `Retry-After` header. Every request emits structured JSON log.

**Independent Test**: Send 6 auth requests in <60s from one IP — 6th returns `HTTP 429` with `Retry-After` header. Every request produces a JSON log line with `reqId`, `method`, `url`, `status`, `responseTime`.

### Tests for US7 ⚠️ Write these first — they MUST FAIL before implementation

- [X] T051 [P] [US7] Write failing test: 6th request to `POST /api/auth/*` within 60s from same IP returns `429` with `Retry-After` header in `apps/backend/src/__tests__/middleware/rate-limit-auth.test.ts`
- [X] T052 [P] [US7] Write failing test: 101st request to general API endpoint within 60s from authenticated user returns `429` in `apps/backend/src/__tests__/middleware/rate-limit-general.test.ts`
- [X] T053 [P] [US7] Write failing test: rate-limited caller waits for `Retry-After` duration then sends next request — it is processed normally (200) in `apps/backend/src/__tests__/middleware/rate-limit-recovery.test.ts`
- [X] T054 [P] [US7] Write failing test: every request produces a JSON log line containing `reqId`, `method`, `url`, `status`, `responseTime` — no PII in log output in `apps/backend/src/__tests__/middleware/logging.test.ts`

### Implementation for US7

- [X] T055 Write `apps/backend/src/middleware/logging.ts` — `pino-http` middleware; sets `genReqId` to UUID v4; log fields: `reqId`, `method`, `url`, `statusCode`, `responseTime`, `userId` (read from `req.auth?.userId` after auth middleware runs — null for unauthenticated requests); configure `redact` to cover `['req.body.password', 'req.body.email', 'req.body.name', 'req.headers.authorization', '*.token']` so PII never appears in logs (Constitution Principle VIII). *(Fixes M2)*
- [X] T056 Write `apps/backend/src/middleware/rate-limit.ts` — `RateLimiterRedis` instances per route category (auth: 5/60s/IP, AI: 10/60s/user, booking: 20/60s/user, general-auth: 100/60s/user, general-unauth: 20/60s/IP); `createRateLimitMiddleware(category)` factory returns Express middleware; sets `Retry-After` header on 429
- [X] T057 Update `apps/backend/src/index.ts` — register middleware in this exact order: (1) `loggingMiddleware` — generates `reqId` on every request; (2) auth extraction middleware (Clerk `getAuth`) — populates `req.auth.userId`; (3) `rateLimitMiddleware('general')` as default global rate limit; (4) route handlers. This order is required: logging must run first to capture all requests; auth runs before rate-limit so user-based limits have `userId` available. Export `createRateLimitMiddleware` for per-route override. *(Fixes H4)*
- [X] T082 [P] [US7] Write `apps/backend/src/routes/health.ts` — `GET /health` returning `{ status: 'ok', timestamp: new Date().toISOString() }` with HTTP 200; register in `index.ts` before rate-limit middleware (health checks MUST NOT be rate-limited). *(Fixes H2 — required by quickstart.md T078 validation step)*

**Checkpoint**: `npx nx test backend -- --testPathPattern=middleware` passes (T051–T054 green). `curl localhost:3001/health` returns `{"status":"ok"}`. Exceeding auth rate limit returns `429` + correct `Retry-After` value. Every request log line includes `reqId`; no PII in log output.

---

## Phase 7: User Story 3 — Predictable Page Structure (Priority: P2)

**Goal**: Shared `AppShell` and `MobileShell` layout components. Any page wrapped in `AppShell` automatically gets correct responsive structure at all 4 breakpoints.

**Independent Test**: Render `<AppShell>` at viewport >900px — 3-column layout (240px + flex + 300px). Render at <600px — single column + bottom nav. Omit `rightSidebar` — main content fills available space.

### Tests for US3 ⚠️ Write these first — they MUST FAIL before implementation

- [X] T058 [P] [US3] Write failing test: `AppShell` at >1200px viewport renders `leftSidebar` (240px), `main` (flex), `rightSidebar` (300px) in `apps/frontend/__tests__/layout/appshell-desktop-large.test.tsx`
- [X] T059 [P] [US3] Write failing test: `AppShell` at 901–1200px viewport renders the same 3-column layout in `apps/frontend/__tests__/layout/appshell-desktop.test.tsx`
- [X] T060 [P] [US3] Write failing test: `AppShell` at 600–900px viewport (tablet) renders 2-column layout (sidebar hidden or collapsed, main content + optional right sidebar) in `apps/frontend/__tests__/layout/appshell-tablet.test.tsx`
- [X] T083 [P] [US3] Write failing test: `AppShell` at <600px viewport renders single-column and `BottomNav` (68px) is present; `AppShell` without `rightSidebar` prop — main content has no 300px right constraint at any breakpoint in `apps/frontend/__tests__/layout/appshell-mobile.test.tsx`. *(Fixes M1 — all 4 spec breakpoints now have test coverage)*

### Implementation for US3

- [X] T061 Write `apps/frontend/src/components/layout/AppShell.tsx` — accepts `children` (main content) and optional `rightSidebar` slot; renders 3-column at `>900px` (left sidebar 240px + flex main + right sidebar 300px) and single-column + bottom nav at `<600px`; uses design tokens for all spacing/colours
- [X] T062 [P] Write `apps/frontend/src/components/layout/MobileShell.tsx` — single-column layout with `BottomNav` pinned at 68px; accepts `children`
- [X] T063 Write `apps/frontend/src/components/layout/index.ts` — re-export `AppShell`, `MobileShell`

**Checkpoint**: `npx nx test frontend -- --testPathPattern=layout` passes (T058–T060 green). Wrapping any content in `AppShell` renders correct structure at all 4 breakpoints (test each breakpoint).

---

## Phase 8: User Story 4 — Reusable UI Primitives (Priority: P2)

**Goal**: Five token-aware, accessible UI primitives (Button, Card, Badge, Avatar, Skeleton) that any feature sprint can compose without custom styles.

**Independent Test**: Build a feature card using only `Button`, `Card`, `Badge`, `Avatar` — no custom CSS needed. All components pass WCAG 2.1 AA.

### Tests for US4 ⚠️ Write these first — they MUST FAIL before implementation

- [X] T064 [P] [US4] Write failing test: `<Button loading>` renders loading indicator and `onClick` does not fire in `apps/frontend/__tests__/ui/button.test.tsx`
- [X] T065 [P] [US4] Write failing test: `<Badge variant="cyan">` renders with `var(--color-accent-cyan)` text/background (no hardcoded value) in `apps/frontend/__tests__/ui/badge.test.tsx`
- [X] T066 [P] [US4] Write failing test: `<Avatar>` with no `src` renders initials derived from `name` prop in `apps/frontend/__tests__/ui/avatar.test.tsx`
- [X] T067 [P] [US4] Write failing accessibility test: all 5 primitives pass axe-core WCAG 2.1 AA audit (no violations) in `apps/frontend/__tests__/ui/accessibility.test.tsx`

### Implementation for US4

- [X] T068 Write `apps/frontend/src/components/ui/Button.tsx` — variants: `primary` (bg-accent-cyan), `secondary` (bg-elevated), `ghost` (transparent); sizes: `sm / md / lg`; `loading` prop disables interaction and renders spinner; WCAG 2.1 AA focus ring
- [X] T069 [P] Write `apps/frontend/src/components/ui/Card.tsx` — `bg-card` background, `rounded-card` (16px) border-radius, subtle shadow; `hover:bg-elevated` elevation effect; accepts `children`
- [X] T070 [P] Write `apps/frontend/src/components/ui/Badge.tsx` — variants: `cyan | gold | green | purple | red`; maps to corresponding `--color-accent-*` tokens; small pill shape
- [X] T071 [P] Write `apps/frontend/src/components/ui/Avatar.tsx` — renders `<img>` if `src` provided; falls back to initials (first + last word of `name`) on a `bg-elevated` circle if `src` is missing or errors; `alt` attribute always set
- [X] T072 [P] Write `apps/frontend/src/components/ui/Skeleton.tsx` — animated shimmer placeholder using `bg-elevated` + CSS animation; accepts `className` for sizing
- [X] T073 Write `apps/frontend/src/components/ui/index.ts` — re-export `Button`, `Card`, `Badge`, `Avatar`, `Skeleton`

**Checkpoint**: `npx nx test frontend -- --testPathPattern=ui` passes (T064–T067 green). All 5 components render correctly and pass axe-core audit. No hardcoded colour values in any component file.

---

## Phase 9: CI/CD + Polish

**Purpose**: GitHub Actions pipelines, env templates, and final smoke-test of quickstart.

- [X] T074 Write `.github/workflows/backend.yml` — jobs: `lint` (ESLint), `type-check` (tsc --noEmit), `test` (vitest with coverage), `build` (tsc output); triggers on PR to any branch; target total pipeline time ≤10 min
- [X] T075 [P] Write `.github/workflows/frontend.yml` — jobs: `lint` (ESLint + Stylelint), `type-check`, `test` (vitest), `build` (next build); triggers on PR to any branch
- [X] T076 Write `apps/backend/.env.example` — all required env vars with placeholder values (matches `BackendConfigSchema` exactly); no real secrets
- [X] T077 [P] Write `apps/frontend/.env.example` — all `NEXT_PUBLIC_*` vars with placeholder values (matches `FrontendConfigSchema` exactly)
- [X] T078 Validate `quickstart.md` against actual project: run `docker compose up -d`, `drizzle-kit migrate`, `npm run dev:backend`, and `curl localhost:3001/health` — confirm all steps in quickstart.md succeed

---

## Dependencies & Execution Order

### Phase Dependencies

```
Phase 1 (Setup)
  └─▶ Phase 2 (Foundational) — BLOCKS all user stories
        ├─▶ Phase 3 (US5 + US6 — P1) ─── backend team: parallel with Phase 4/6
        ├─▶ Phase 4 (US1 — P1)        ─┐ frontend team: tokens must complete first
        │     └─▶ Phase 5 (US2 — P1)  ─┤ nav depends on tokens
        │           └─▶ Phase 7 (US3) ─┘ layouts depend on tokens + nav
        ├─▶ Phase 6 (US7 — P2)           backend team: parallel with Phase 3
        └─▶ Phase 8 (US4 — P2)           depends on US1 tokens only; parallel with US2/US7
              └─▶ Phase 9 (Polish)
```

### User Story Dependencies

- **US5 + US6 (Phase 3)**: Independent after Phase 2 — no UI dependencies
- **US1 (Phase 4)**: Independent after Phase 2 — frontend only
- **US2 (Phase 5)**: Depends on US1 completion (nav uses design tokens from globals.css)
- **US7 (Phase 6)**: Independent after Phase 2 — backend only
- **US3 (Phase 7)**: Depends on US1 (AppShell uses design tokens) and US2 (AppShell includes nav)
- **US4 (Phase 8)**: Depends on US1 (primitives use design tokens); independent from US2/US3
- **Phase 9**: Depends on all prior phases

### TDD Mandate (Constitution Principle XIV)

Within each user story phase, strict order:
1. Write failing tests (RED) — commit
2. Implement until tests pass (GREEN) — commit
3. Refactor if needed without breaking tests — commit

---

## Parallel Execution Examples

### Phase 2 (Foundational) — launch together

```
T007: libs/types/src/index.ts
T008: libs/constants/src/index.ts      ← parallel with T007
T018: vitest.config.ts backend         ← parallel with T007, T008
T019: vitest.config.ts frontend        ← parallel with T018
```

### Phase 3 (DB Schema) — test tasks launch together

```
T020: migrations.test.ts               ← RED
T021: fk-constraints.test.ts           ← RED, parallel with T020
T022: audit-trigger.test.ts            ← RED, parallel with T020
T023: consent-records.test.ts          ← RED, parallel with T020
```

Then schema files in parallel:

```
T027: profiles.ts
T028: verification-status.ts           ← parallel with T027
T029: sessions.ts                      ← parallel with T027
T030: consent-records.ts               ← parallel with T027
T031: audit-logs.ts                    ← parallel with T027
```

### Phase 8 (UI Primitives) — all components are independent

```
T068: Button.tsx
T069: Card.tsx       ← parallel
T070: Badge.tsx      ← parallel
T071: Avatar.tsx     ← parallel
T072: Skeleton.tsx   ← parallel
```

---

## Implementation Strategy

### MVP First (P1 Stories Only)

1. Complete Phase 1 (Setup)
2. Complete Phase 2 (Foundational) — CRITICAL GATE
3. Complete Phase 3 (US5 + US6: DB schema + privacy)
4. Complete Phase 4 (US1: Design tokens)
5. Complete Phase 5 (US2: Config-driven nav)
6. **STOP and VALIDATE**: Sprint 1 P1 stories are complete — all 8 tables queryable, tokens enforced, nav driven by config
7. Continue to P2 stories

### Incremental Delivery (Full Sprint 1)

1. Setup + Foundational → shared infrastructure ready
2. US5 + US6 (Phase 3) → DB + compliance ready → backend team unblocked
3. US1 (Phase 4) → design tokens + enforcement ready → frontend team unblocked
4. US2 (Phase 5) → config nav live (depends on US1 tokens)
5. US7 (Phase 6) → rate limiting + logging live → backend team completes
6. US3 (Phase 7) → AppShell + MobileShell live
7. US4 (Phase 8) → all UI primitives live
8. Phase 9 → CI/CD + env templates → sprint complete

### Parallel Team Strategy

With backend and frontend developer working in parallel after Phase 2:

- **Backend**: Phase 3 (DB schema) → Phase 6 (rate limit + logging)
- **Frontend**: Phase 4 (tokens) → Phase 5 (nav) → Phase 7 (layouts) → Phase 8 (primitives)

---

## Notes

- `[P]` tasks operate on different files — no merge conflicts when run concurrently
- Every test task must produce a **failing** test before the matching implementation task starts
- `libs/types` and `libs/constants` must be built (`npx nx build types`, `npx nx build constants`) before `apps/backend` or `apps/frontend` can import them
- Drizzle-kit migration files (`0001_*.sql`, `0002_*.sql`) are committed to version control
- The audit trigger (T034) is hand-written SQL — not auto-generated by drizzle-kit
- `process.env` ESLint rules (T014/T015) must be in place before any feature code is written in later sprints
- Stop at each **Checkpoint** to validate the user story independently before proceeding
