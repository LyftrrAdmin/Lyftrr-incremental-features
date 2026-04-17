# LYFTRR Spec-Kit Runbook

Step-by-step commands to run with Claude Code. Each sprint follows the same 6-command sequence.

---

## Sprint Workflow (per sprint)

```
speckit-specify  →  speckit-clarify  →  speckit-plan  →  speckit-tasks  →  speckit-analyze  →  speckit-implement
```

| Step | Command | Purpose |
|------|---------|---------|
| 1 | `/speckit-specify` | Write the feature spec from the description |
| 2 | `/speckit-clarify` | Ask up to 5 targeted questions to de-risk ambiguity before planning |
| 3 | `/speckit-plan` | Research decisions + design data model and contracts |
| 4 | `/speckit-tasks` | Generate the task list (TDD-ordered, by user story) |
| 5 | `/speckit-analyze` | Cross-check spec → plan → tasks for gaps, conflicts, coverage |
| 6 | `/speckit-implement` | ⏸ Deferred — will be run manually per sprint when ready to build |

> **Note on speckit-clarify**: This step is optional but recommended. It can be skipped if the spec has no ambiguities. When speckit-specify already resolved all NEEDS CLARIFICATION markers interactively, clarify may be a no-op — run it anyway to confirm no critical gaps remain.

> **Note on speckit-implement**: All implement steps are intentionally deferred. The spec → plan → tasks → analyze pipeline will be run for all sprints first, producing a complete task list across all sprints. Implementation will be triggered manually per sprint.

---

## Progress Tracker

| Sprint | specify | clarify | plan | tasks | analyze | implement |
|--------|---------|---------|------|-------|---------|-----------|
| **Phase 0 — Constitution** | — | — | — | — | — | ✅ Done |
| **Sprint 1 — Foundation** | ✅ Done | ⏭ Skipped¹ | ✅ Done | ✅ Done | ✅ Done² | ⏸ Deferred |
| **Sprint 2 — Onboarding** | ✅ Done | ⏭ Skipped³ | ✅ Done | ✅ Done⁴ | ✅ Done⁴ᵃ | ⏸ Deferred |
| **Sprint 3 — Home + Rise** | ✅ Done | ✅ Done⁵ | ✅ Done | ✅ Done⁶ | ✅ Done⁶ᵃ | ⏸ Deferred |
| **Sprint 4 — Connect + Profile + Settings** | ✅ Done | ✅ Done⁷ | ✅ Done⁸ | ✅ Done⁹ | ⏭ Skipped¹⁰ | ⏸ Deferred |
| **Sprint 5 — Sessions + Feed + Verification** | ✅ Done | ✅ Done¹¹ | ✅ Done¹² | ✅ Done¹³ | ✅ Done¹⁴ | ⏸ Deferred |
| **Sprint 6 — AI + Payments + Polish** | ✅ Done¹⁵ | ✅ Done¹⁶ | ✅ Done¹⁷ | ✅ Done¹⁸ | ✅ Done¹⁹ | ⏸ Deferred |

**Footnotes:**
1. Skipped — spec had no NEEDS CLARIFICATION markers left after specify resolved them interactively.
2. Analyze found 2 CRITICAL + 4 HIGH issues; all remediated (spec.md, constitution.md, tasks.md updated on 2026-04-17).
3. Skipped — 2 NEEDS CLARIFICATION markers (consent withdrawal behaviour + Dual path step count) resolved within specify on 2026-04-17.
4. Tasks: 82 tasks (T001–T082) after remediation; T078–T082 added post-analyze.
4a. Analyze found 2 CRITICAL + 3 HIGH issues; all remediated (spec.md SC-002 amended; tasks.md T078–T082 added; Phase 7 deduplication fixed).
5. Clarify: 3 Q&As answered (mobile sidebar layout, skills storage, activity feed mechanism). Saved to `specs/003-home-rise/clarifications.md`.
6. Tasks: 78 tasks (T001–T078) after remediation; T072–T078 added post-analyze.
6a. Analyze found 1 CRITICAL + 3 HIGH + 4 MEDIUM + 3 LOW issues; all 11 remediated (spec.md FR-001/edge-cases updated; tasks.md T072–T078 added + T009/T030/T050 amended; plan.md error boundaries + bundle-analyzer exception + Constitution IX noted; data-model.md Infinity→Number.MAX_SAFE_INTEGER; contracts/home-api.ts JSDoc added).
7. Clarify: 3 Q&As (all recommendations accepted) — Dual users on Experts grid (Q1), Sprint 4 npm package budget (Q2), user_settings table for notifications+privacy (Q3). Saved to `specs/004-connect-profile-settings/spec.md` Clarifications section.
8. Plan: 6 decisions in research.md; contracts for connect-api, profile-api, settings-api; data-model.md (2 new tables: `user_settings`, `audit_logs`; `profiles` +3 cols); quickstart.md (10 seed users, 8 US test scenarios); plan.md (9 phases A-I, Constitution Check all 14 principles). Zero new npm packages.
9. Tasks: 91 tasks (T001–T091) across 11 phases; TDD-ordered test tasks before each story's implementation; 8 user stories + polish phase. MVP = US1 (Phase 1–3 only).
10. Analyze: interrupted mid-execution; skipped. Can be re-run before implement if needed.
11. Clarify: 3 Q&As (all recommendations accepted) — Lifter session review location (Q1: unified `/sessions` page, role-aware CTAs), frontend notification polling (Q2: client-side poll every 30s, no SSE/WebSocket), nav bell scope (Q3: no notification bell in Sprint 5). Applied to spec.md FR-010, FR-011, and Assumptions.
12. Plan: 7 decisions in research.md; 6 contract files (sessions, feedback, notifications, activity, verification, admin); data-model.md (4 schema changes + 3 new tables); quickstart.md (6 seed users/sessions, 8 US smoke tests); plan.md (9 phases A–I, Constitution Check all 14 principles ✅). 1 new npm package: `@100mslive/react-sdk` (frontend only, dynamic import).
13. Tasks: 89 tasks (T001–T089) across 11 phases; TDD-ordered test tasks before each story's implementation; 8 user stories + Polish phase. MVP = US1+US2 (Phases 1–4, T001–T041).
14. Analyze: 0 CRITICAL, 2 HIGH, 5 MEDIUM, 2 LOW found. All 9 issues remediated: T090–T091 added (missing GET /api/notifications route; Home sidebar not wired to FR-026); T092 added (nav.config.ts update, Constitution V); T093 added (nav items for /sessions + /activity); T031 amended (calendar endpoint test); T043 amended (SESSION_COMPLETE_XP constant ref); T063 amended (removed unreadCount per clarification Q3); spec FR-027 clarified (session_reminder = in_app_notifications only, not activity_feed); SC-002 amended (5s insert + poll-bounded delivery); edge case added (late join window). Total tasks: 93 (T001–T093).
15. Specify: `specs/006-ai-payments-gamification/spec.md` — 45 FRs (FR-001–045), 10 edge cases, 10 success criteria, 6 user stories (P1–P6). Domains: Gamification XP + badges (P1), Razorpay session payments (P2), Subscription plans + receipts (P3), Career Trajectory AI (P4), Real 8-signal matching (P5), Pulse AI engine (P6). Zero NEEDS CLARIFICATION markers. All checklist items pass.
16. Clarify: 3 Q&As (all recommendations accepted) — session value model (Q1: platform-wide constant, no per-Lifter pricing in Sprint 6), Pulse insights placement (Q2: replace Priority Actions section, renamed "Pulse Insights"), insight cap scope (Q3: per HTTP request, server-side impression idempotency). Applied to FR-015, FR-039, and Assumptions.
17. Plan: 6 research decisions; contracts for gamification-api, payments-api, matching-api, pulse-api, trajectory-api; data-model.md (2 ALTER TABLEs + 6 new tables: `xp_grants`, `badges`, `match_scores`, `pulse_insights`, `razorpay_orders`, `subscription_records`); quickstart.md (5 seed users, 6 smoke test scenarios); plan.md (9 phases A–I, Constitution Check all 14 principles ✅). 3 new backend npm packages: `razorpay`, `@google-cloud/vertexai`, `@google-cloud/pubsub`.
18. Tasks: 84 tasks (T001–T084) across 9 phases; TDD-ordered test tasks before each story's implementation; 6 user stories + Polish phase. MVP = US1+US2 (Phases 1–4, T001–T045). Key notes: `express.raw()` required for Razorpay webhook HMAC; `INSERT ON CONFLICT DO NOTHING` for xp_grants/badges/pulse_insights idempotency; Gemini failures silent to users; Redis key `match:${riserId}:${lifterId}` TTL 25h.
19. Analyze: 0 CRITICAL, 4 HIGH, 5 MEDIUM, 2 LOW found across 11 findings (A1, C1, D1, E1–E5, I1–I2, U1). All 11 remediated: T025 amended (`checkDailyCap` DB helper vs pure fn); T033 amended (Dual user access on gamification routes); T039 amended (GET /api/payments/status/:orderId test + SC-003 <5s assert); T049 amended (Drizzle ORM replaces raw SQL + monthly quota cron `0 0 1 * *` in billing.worker.ts); T066 amended (nightly match cron `30 20 * * *` in matching.worker.ts); T084 amended (SC-002 <3s checkout assert); T085 added (XP trigger wiring into session.service.ts + feedback + profile); T086 added (auto match recompute wiring into profile + session services); T087 added (refund webhook handler + `refund_issued` audit log); spec.md FR-025 amended (PDF → HTML receipt); data-model.md camelCase fix (`trajectorySimilarity`). Final task count: 87 (T001–T087).

---

## Phase 0 — One-Time Setup

### Command 1: Establish Project Constitution ✅ Done

```
/speckit-constitution
```

**Input:**

```
Project: LYFTRR — AI-powered professional mentoring platform

Core Principles:

I. Impact Over Revenue
All features must be framed around lives changed, not transactions completed. Language must follow the terminology guide: "session value" not "price", "request a session" not "book/purchase", "value created" not "earnings".

II. AI Enhances, Never Replaces
Pulse AI provides contextual proactive insights (not a chatbot). Every AI-generated output (trajectory, match explanation, nudge) must have a human-readable rationale. AI SLAs: trajectory <60s, matching <200ms.

III. Three User Types — No Assumptions
The platform serves Risers (cyan, growth-focused), Lifters (gold, impact-focused), and Dual users (purple, both). Every feature must handle all three states. Never assume a user is only one type.

IV. Mobile-First, India-Optimised
All UI must pass WCAG 2.1 AA. Target <500KB page weight, <2.5s LCP on 4G India. Use 100ms for video (India PoPs), Razorpay for payments (full UPI support), Cloudflare India CDN.

V. Config-Driven Navigation
Sidebar and bottom nav are driven by a config object, not hardcoded. Adding a new section must never require touching the nav component directly.

VI. Global Design Tokens and Theme Management
All visual decisions — colours, typography, spacing, shadows, border radii, breakpoints — MUST be defined as Tailwind CSS custom properties (design tokens) in a single source of truth (`tailwind.config.ts` + `globals.css`). Rules:
- No hardcoded hex values, pixel values, or font names anywhere in component code. Always reference a token (e.g., `text-accent-cyan`, `bg-card`, `rounded-card`).
- Theming (dark/light or brand variants) MUST be achievable by swapping token values, not by touching component code.
- Token naming MUST be semantic (e.g., `color-surface-elevated`, not `color-gray-800`) so tokens describe intent, not appearance.
- Any new colour, spacing value, or typography style introduced in a PR MUST first be added as a named token — raw values in components are a PR blocker.

VI. Data Integrity via PostgreSQL + ORM
PostgreSQL is the single source of truth for all state. Redis is for cache and job queuing only — never the primary store. pgvector for embeddings. No state duplication between DB and cache.
All database access MUST go through an ORM (Drizzle ORM preferred). Raw SQL queries are forbidden except for pgvector similarity searches where the ORM lacks native support. Schema changes MUST be made via ORM migration files, never ad-hoc SQL.

VII. Compliance-First (GDPR, DPDP Act 2023, SOC 2, ISO 27001 Readiness)
All features MUST be built with compliance as a first-class concern, not a post-launch retrofit. Specific rules:
- PII (name, email, phone, location, LinkedIn URL, career data) MUST be encrypted at rest and in transit. Never logged in plaintext.
- Data residency: all user data stored in India-region infrastructure.
- Every data collection point MUST have a stated purpose, retention period, and deletion path.
- Users MUST be able to export all their data and request full deletion (right to erasure).
- India DPDP Act 2023: explicit user consent MUST be obtained before collecting any personal data. Consent records must be stored with timestamp and purpose. Users must be able to withdraw consent. Data breaches must be reported to the Data Protection Board within 72 hours.
- Audit logs MUST be written for all privileged actions (admin approvals, verification decisions, payment events, auth events). Logs are append-only and retained for minimum 1 year.
- Secrets MUST never be hardcoded or committed to git. Dev uses .env files (gitignored); prod uses GCP Secret Manager.
- All third-party data processors (Clerk, Razorpay, 100ms, Postmark) MUST be documented in a data processing register.
- Access control: principle of least privilege on all service accounts, DB roles, and API keys.
- This principle exists to lay the groundwork for SOC 2 Type II and ISO 27001 certifications post-launch. Any shortcut that would block certification is a blocker for the PR.

VIII. Graceful Degradation
Every feature that depends on a third-party service MUST define and implement a fallback. No feature may show a blank screen or unhandled error when an external dependency is unavailable. Required fallbacks:
- AI (Gemini / trajectory / Pulse): show cached result or a "generating..." skeleton — never block page render. AI failures MUST be silent to the user and logged for retry.
- Video (100ms): if room creation fails, show a clear "retry" CTA and offer to reschedule. If mid-session, offer audio-only fallback.
- Payments (Razorpay): if checkout fails to open, surface a retry option with order ID preserved — never double-charge.
- All async jobs (BullMQ): failures MUST be retried with exponential backoff. After max retries, route to dead-letter queue and alert via monitoring — never silently drop.

IX. Shared Type Contracts (Frontend ↔ Backend)
All API request/response types MUST be defined as shared TypeScript types in `libs/types`. The backend MUST validate all incoming data against Zod schemas derived from these shared types. The frontend MUST consume the same types — no duplicated interface definitions. This is non-negotiable: type drift between frontend and backend is a class of silent bug this platform cannot afford given the complexity of session state machines and AI payloads.

X. Background Job Design
All BullMQ jobs MUST be:
- Idempotent: running a job twice with the same input MUST produce the same outcome with no side effects (no duplicate notifications, no double XP, no duplicate emails).
- Retryable: define explicit retry count (max 3) and backoff strategy (exponential) per queue.
- Observable: every job MUST log start, completion, and failure with job ID and payload summary (no PII in logs).
- Dead-lettered: failed jobs after max retries MUST be moved to a dead-letter queue and trigger a monitoring alert.
- Versioned: job payload schema changes MUST be backwards compatible or introduce a new job type — never modify an existing job schema in place.

XI. Rate Limiting and Abuse Prevention
All public-facing API endpoints MUST enforce rate limiting. Required minimums:
- Auth endpoints (sign-in, sign-up, OTP): 5 requests / minute per IP.
- AI endpoints (trajectory generation, Pulse insights): 10 requests / minute per user.
- Session booking: 20 requests / minute per user.
- General API: 100 requests / minute per authenticated user, 20 per unauthenticated IP.
Rate limit responses MUST return HTTP 429 with a Retry-After header. Rate limiting is also a SOC 2 control — its absence is a compliance gap.

XIII. Clean Code and Shallow Nesting
Code MUST be written for readability first. Rules:
- Maximum nesting depth of 2 levels in any function. If a third level is needed, extract a named function.
- Prefer early returns (guard clauses) over nested if-else chains.
- Functions MUST do one thing. If a function needs a comment to explain what it does, it needs to be split.
- Maximum function length: 30 lines. Anything longer MUST be broken into smaller named functions.
- No magic numbers or strings — use named constants.
- Variable and function names MUST be descriptive enough to read as plain English. Abbreviations are forbidden except for universally accepted ones (id, url, api).
- No dead code — commented-out blocks, unused variables, and unreachable branches are PR blockers.
- All constants and configuration values MUST be declared in a single centralised location (`libs/constants` for shared values, `app/constants` for app-specific values). Inline literals in components are forbidden unless the value is genuinely local and one-off (e.g., a single animation duration used nowhere else). If the same literal appears more than once anywhere in the codebase, it MUST become a named constant.
- All environment-dependent config (API URLs, feature flags, third-party keys) MUST be accessed via a single `config.ts` module that reads from environment variables — components and services MUST never read `process.env` directly.

XIV. Test-Driven Development (NON-NEGOTIABLE)
All feature code MUST follow the Red-Green-Refactor cycle: tests are written first and must fail before implementation begins. No implementation code is written without a failing test. Rules:
- Unit tests: all business logic (matching algorithm, gamification XP, session state machine, verification scoring, job handlers) MUST be unit tested.
- Integration tests: all API endpoints MUST have integration tests covering happy path, validation errors, and auth failure cases.
- No merging code with skipped or commented-out tests.
- Test coverage minimum: 80% line coverage on backend business logic, 70% on frontend non-UI logic.
- Observability: every backend route MUST emit structured logs (request ID, user ID — no PII, status, duration). Every background job MUST log start, success, and failure.
- Lighthouse ≥95 on all new pages (performance, accessibility, best practices).

Tech Stack:
- Frontend: Next.js (App Router), React 19, Tailwind 4, Zustand, React Query
- Backend: Express + TypeScript on Google Cloud Run
- DB: PostgreSQL (Cloud SQL) + Drizzle ORM + Redis (BullMQ) + pgvector
- AI: Google Vertex AI (Gemini 2.5 Pro)
- Auth: Clerk (initial phases); post-launch migration to custom JWT + OAuth planned if volume justifies it — auth logic MUST be isolated behind an auth adapter layer so switching is a config change, not a refactor
- Video: 100ms
- Payments: Razorpay
- Infra: GCP, Cloudflare, Docker Compose (local)

Governance:
Constitution supersedes all other practices. All PRs must verify compliance with these principles. Amendments require documented justification.
```

---

## Phase 1 — Sprint 1: Foundation

> Auth (Clerk) is already integrated. Sprint 1 focuses on design system, config-driven navigation, shared layouts, and DB scaffolding.

| Step | Status |
|------|--------|
| Command 2: specify | ✅ Done |
| Command 3: clarify | ⏭ Skipped — no ambiguities remained after specify |
| Command 4: plan | ✅ Done — `specs/001-platform-foundation/plan.md` |
| Command 5: tasks | ✅ Done — 83 tasks (T001–T083) |
| Command 6: analyze | ✅ Done — 2 CRITICAL + 4 HIGH found and remediated |
| Command 7: implement | ⏸ Deferred |

### Command 2: Create Sprint 1 Spec ✅ Done

```
/speckit-specify
```

**Input:**

```
Feature: Foundation — Design System, Config-Driven Navigation, Shared Layouts, and Database Schema

Build the foundational layer for the LYFTRR platform. This sprint has no user-facing features — it establishes everything downstream sprints depend on.

Scope:

1. Design Tokens
   - Implement Tailwind 4 CSS custom properties for the full LYFTRR design system:
     - Backgrounds: #121212 (primary), #1c1c1e (card), #2c2c2e (elevated)
     - Accents: Cyan #4ECDC4 (Risers), Gold #f59e0b (Lifters), Green #22c55e, Purple #a855f7, Red #ef4444
     - Typography: Montserrat (display, 700-900) + Inter (body, 400-700)
     - Spacing scale: 4px base (4, 8, 12, 16, 24, 32, 48, 64)
     - Border radius: 4/8/12/16px, 50%

2. Config-Driven Navigation
   - A nav config file (nav.config.ts) that defines sidebar items and bottom nav items
   - Each item has: icon, label, href, roles (riser | lifter | both | all), badge support
   - Left sidebar (240px desktop), bottom nav bar (68px mobile, 56px header)
   - No nav item hardcoded in components — everything reads from config

3. Shared Layouts
   - AppShell: three-column desktop layout (240px left + flex main + 300px right sidebar)
   - MobileShell: single-column + bottom nav
   - Responsive breakpoints: <600px, 600-900px, 901-1200px, >1200px
   - Both shells accept children and rightSidebar slots

4. Core UI Primitives
   - Button (primary/secondary/ghost, all sizes, loading state)
   - Card (standard #1c1c1e background, 16px radius, hover elevation)
   - Badge (colour variants: cyan/gold/green/purple/red)
   - Avatar (with initials fallback)
   - Skeleton loader

5. Database Schema (PostgreSQL via Drizzle ORM migrations)
   - users table: id, clerk_id, email, name, avatar_url, user_type (riser|lifter|both), created_at, updated_at
   - profiles table: user_id FK, bio, linkedin_url, current_role, current_company, years_experience, industry, skills[], goals[]
   - verification_status table: user_id FK, status (pending|approved|rejected), score, reviewed_at
   - sessions table: id, riser_id FK, lifter_id FK, status (PENDING|ACCEPTED|SCHEDULED|IN_PROGRESS|COMPLETED|CANCELLED|EXPIRED|NO_SHOW), topic, scheduled_at, video_room_id, created_at
   - consent_records table: id, user_id FK, purpose (enum: onboarding|marketing|analytics), consent_given (bool), privacy_notice_version, timestamp, withdrawn_at (nullable) — required by DPDP Act 2023
   - audit_logs table: id, actor_user_id FK, action (enum), entity_type, entity_id, metadata (jsonb — no PII), created_at — append-only, used for SOC 2 audit trail
   - Add B2B-ready columns as nullable stubs: org_id on users, enterprise_tier on users

6. Shared Libraries Setup (monorepo foundation)
   - `libs/types`: all shared TypeScript request/response types + Zod schemas. Frontend and backend both import from here — no type duplication allowed
   - `libs/constants`: all shared constants (XP thresholds, level names, badge definitions, skills taxonomy, gamification rules, session status enum values)
   - `apps/backend/src/config.ts`: single module that reads all env vars (DATABASE_URL, REDIS_URL, CLERK_SECRET_KEY, etc.) — no `process.env` access anywhere else in backend
   - `apps/frontend/src/config.ts`: same pattern for frontend env vars (NEXT_PUBLIC_*)

7. Auth Adapter Layer
   - Create `libs/auth/adapter.ts` that wraps Clerk. All auth operations (get current user, verify token, get session) MUST go through this adapter — no direct Clerk SDK imports in feature code
   - This ensures a future migration to custom JWT is a single-file change

8. Rate Limiting Middleware
   - Install and configure rate limiting middleware on the Express backend
   - Apply per-route limits per constitution Principle XII: auth routes (5/min/IP), AI routes (10/min/user), session booking (20/min/user), general API (100/min/user, 20/min unauthenticated)
   - Return HTTP 429 with Retry-After header on breach

9. CI/CD
   - GitHub Actions pipeline: lint → type-check → test → build
   - Separate workflows for frontend and backend
   - Auto-deploy to staging on merge to main

Non-goals for this sprint: no actual pages, no onboarding, no AI, no payments.
```

### Command 3: Clarify Sprint 1 ⏭ Skipped

```
/speckit-clarify
```

> No ambiguities remained — specify resolved all markers interactively.

### Command 4: Plan Sprint 1 ✅ Done

```
/speckit-plan
```

> Output: `specs/001-platform-foundation/plan.md`, `data-model.md`, `contracts/`, `quickstart.md`

### Command 5: Generate Sprint 1 Tasks ✅ Done

```
/speckit-tasks
```

> Output: `specs/001-platform-foundation/tasks.md` — 83 tasks (T001–T083) across 9 phases

### Command 6: Analyze Sprint 1 ✅ Done

```
/speckit-analyze
```

> Found 2 CRITICAL + 4 HIGH + 5 MEDIUM + 3 LOW. All CRITICAL and HIGH issues remediated:
> - C1: Added `requireConsent()` service guard (T080, T081)
> - C2: Amended constitution §VII with explicit DDL-in-migration exception
> - H1: Merged duplicate FR-019/FR-020 in spec.md
> - H2: Added GET /health endpoint (T082)
> - H3: Fixed pino `redact` config in T055
> - H4: Added AppShell mobile + no-sidebar test (T083)

### Command 7: Implement Sprint 1 ⏸ Deferred

```
/speckit-implement
```

---

## Phase 2 — Sprint 2: Onboarding

> Clerk handles authentication. This sprint builds the post-auth onboarding flows for all three user types.

| Step | Status |
|------|--------|
| Command 8: specify | ✅ Done |
| Command 9: clarify | ⏭ Skipped — 2 clarifications resolved within specify on 2026-04-17 |
| Command 10: plan | ✅ Done — `specs/002-onboarding-flows/plan.md` |
| Command 11: tasks | ✅ Done — 82 tasks (T001–T082) after remediation |
| Command 12: analyze | ✅ Done — 2 CRITICAL + 3 HIGH found and remediated |
| Command 13: implement | ⏸ Deferred |

### Command 8: Create Sprint 2 Spec ✅ Done

```
/speckit-specify
```

**Input:**

```
Feature: Onboarding Flows — Riser, Lifter, and Dual User

After Clerk auth, all new users must complete an onboarding flow before accessing the app. There are three paths based on user type selection.

DPDP Act 2023 Compliance:
Before any personal data is collected, users MUST be shown a consent screen with: what data is collected, why, and how long it's retained. Consent must be explicit (opt-in checkbox — no pre-ticked). A consent_record row MUST be written to the DB with: user_id, purpose=onboarding, privacy_notice_version, timestamp. Users must be able to withdraw consent from Settings later.

Auth Adapter:
All auth operations (get current user, session token) MUST use the `libs/auth/adapter.ts` wrapper — no direct Clerk SDK imports in onboarding components.

Auth Event Audit Logging:
Every auth event MUST write an audit_log entry via the adapter — no auth event should be silent. Required events to log:
- sign_in: user_id, timestamp, method (google|linkedin|email)
- sign_out: user_id, timestamp
- sign_up: user_id, timestamp, method
- token_refresh: user_id, timestamp
- auth_failure: ip_address (no user_id — not yet known), reason, timestamp
No PII beyond user_id in the log payload.

Shared Step (all paths):
- Step 0: Consent screen — display data collection notice, require explicit opt-in before proceeding
- Step 1: Choose user type — "I want to grow" (Riser), "I want to give back" (Lifter), "Both" (Dual)

Riser Path (7 steps total):
0. Consent screen
1. Type selection
2. Current role & company
3. Career goal (target role, target timeline)
4. Skills — current skills (multi-select from taxonomy) + skills to develop
5. Learning preferences (session style: structured/conversational/hands-on; frequency preference)
6. Summary + confirm → redirect to Home

Lifter Path (8 steps total):
0. Consent screen
1. Type selection
2. Current/most recent role & company
3. Expertise areas (multi-select: industries, functions, skills they can mentor on)
4. Years of experience + LinkedIn profile URL
5. Bio (free text, 100-500 chars, NLP quality hint shown)
6. Availability preferences (days of week, timezone, max sessions/week)
7. Summary + submit for verification → redirect to "Verification Pending" state

Dual Path (9 steps total):
0. Consent screen
- Steps 1-5 from Riser path (growth goals)
- Steps 3-6 from Lifter path (expertise + availability)
- Step 9: Summary + confirm + submit for verification

UI Requirements:
- Progress bar at top showing step X of Y
- Back button on every step
- Form validation inline (not on submit)
- All steps persist in local state — refreshing loses no progress
- Smooth slide transition between steps
- Mobile-friendly: full-screen each step, large tap targets

Verification Pending State:
- Shown to all Lifters and Dual users after onboarding
- Message: "We're reviewing your profile — usually 24-48 hours"
- They can browse the platform in read-only Riser mode while waiting
- Status badge shown in header
```

### Command 9: Clarify Sprint 2 ⏭ Skipped

```
/speckit-clarify
```

> 2 clarifications resolved within specify on 2026-04-17:
> - Q1: Consent withdrawal → immediate redirect to sign-in, no data retained
> - Q2: Dual path → 9 steps (steps 1–9); consent is step 0; availability omitted

### Command 10: Plan Sprint 2 ✅ Done

```
/speckit-plan
```

> Output: `specs/002-onboarding-flows/plan.md`, `data-model.md`, `contracts/` (3 files), `research.md`

### Command 11: Generate Sprint 2 Tasks ✅ Done

```
/speckit-tasks
```

> Output: `specs/002-onboarding-flows/tasks.md` — 82 tasks (T001–T082) across 12 phases after post-analyze remediation

### Command 12: Analyze Sprint 2 ✅ Done

```
/speckit-analyze
```

> Found 2 CRITICAL + 3 HIGH + 3 MEDIUM + 2 LOW. All CRITICAL and HIGH issues remediated:
> - C1: FR-004 (consent withdrawal) had zero task coverage → T078 (failing test) + T079 (PATCH /api/consent/withdraw) added
> - C2: SC-002 "within same transaction" impossible for async Clerk webhooks → spec.md SC-002 reworded per event type
> - H1–H3: DualStepDataSchema duplication fixed (Phase 7 rewritten); AppShell badge tasks added (T080–T081); Lighthouse CI task added (T082)

### Command 13: Implement Sprint 2 ⏸ Deferred

```
/speckit-implement
```

---

## Phase 3 — Sprint 3: Home + Rise Pages

| Step | Status |
|------|--------|
| Command 14: specify | ✅ Done — `specs/003-home-rise/spec.md` (25 FRs, 6 user stories) |
| Command 15: clarify | ✅ Done⁵ — 3 Q&As, `specs/003-home-rise/clarifications.md` |
| Command 16: plan | ✅ Done — `specs/003-home-rise/plan.md` |
| Command 17: tasks | ✅ Done — 78 tasks (T001–T078) after remediation |
| Command 18: analyze | ✅ Done — 1 CRITICAL + 3 HIGH + 4 MEDIUM + 3 LOW; all 11 remediated |
| Command 19: implement | ⏸ Deferred |

### Command 14: Create Sprint 3 Spec ✅ Done

```
/speckit-specify
```

**Input:**

```
Feature: Home Dashboard and Rise (Trajectory) Page

Two core pages that form the heart of the Riser experience.

--- HOME PAGE ---

Left area (main content):
- Progress Card: greeting, current level name, XP bar (current/next threshold), streak count with flame icon
- Today's ROI widget: "Value unlocked today: ₹X,XXX" — derived from sessions completed × estimated session value
- Priority Actions: 3 contextual action cards (e.g., "Complete your profile", "Request your first session", "Review session feedback") — these are static stubs for now, will be replaced by Pulse AI in Sprint 6
- Streak widget: current streak days, longest streak, last active date

Right sidebar (300px, desktop only):
- Quick stats: Total sessions, Sessions this month, Match quality average %
- Upcoming session card (if any): expert name/avatar, topic, time, "Join" button
- Recent activity feed: last 5 actions (session completed, badge earned, milestone reached)

Riser vs Lifter vs Dual view differences:
- Riser: shows "Value Unlocked", XP progress, career goal progress
- Lifter: shows "Lives Impacted", "Value Created", return rate %, Legacy Score
- Dual: shows both panels with toggle "My Growth / My Impact"

--- RISE PAGE (Trajectory) ---

This page visualises the user's career trajectory.

Riser view:
- Trajectory path: visual timeline from current role → goal role
- Milestone cards: 4-6 milestones on the path, each showing: milestone name, description, completion %, whether unlocked
- Progress summary: "X of Y milestones completed", estimated time to goal
- ROI display: "Projected value of reaching [goal role]: ₹X LPA uplift"
- Skills gap analysis: skills needed for goal role vs skills current — shown as tag list (have/need)

Lifter view:
- Legacy Trajectory: visual representation of impact goal (e.g., "Help 100 Risers")
- Progress toward impact goal: X of 100 Risers helped
- Legacy milestones: e.g., "First 10 sessions", "First Riser promoted", "50 sessions"
- Value created total + this month

Dual view:
- Toggle between Career Trajectory (Riser view) and Legacy Trajectory (Lifter view)

Data for this sprint:
- Trajectory data is static/seeded — Gemini AI integration comes in Sprint 6
- Use realistic placeholder data that matches the schema
- Skills taxonomy: defined in `libs/constants/skills.ts` as a named export — MUST NOT be hardcoded inline in any component
```

### Command 15: Clarify Sprint 3 ✅ Done

```
/speckit-clarify
```

> 3 Q&As answered on 2026-04-17. Q&As saved to `specs/003-home-rise/clarifications.md`.
> - Q1: Mobile sidebar → stats section above main content (always visible)
> - Q2: User skills storage → `profiles.current_skills` JSON array, seeded directly
> - Q3: Activity feed → dedicated `activity_feed` table, written at event time

### Command 16: Plan Sprint 3 ✅ Done

```
/speckit-plan
```

> Output: `specs/003-home-rise/plan.md`, `research.md` (7 decisions), `data-model.md` (5 new tables + profiles extension + 3 constants files), `contracts/home-api.ts`, `contracts/rise-api.ts`, `quickstart.md`

### Command 17: Generate Sprint 3 Tasks ✅ Done

```
/speckit-tasks
```

> Output: `specs/003-home-rise/tasks.md` — 78 tasks (T001–T078) across 9 phases (1 Setup, 1 Foundational, 6 User Story, 1 Polish); T072–T078 added post-analyze remediation

### Command 18: Analyze Sprint 3 ✅ Done

```
/speckit-analyze
```

### Command 19: Implement Sprint 3 ⏸ Deferred

```
/speckit-implement
```

---

## Phase 4 — Sprint 4: Connect + Profile + Settings

| Step | Status |
|------|--------|
| Command 20: specify | ✅ Done — `specs/004-connect-profile-settings/spec.md` (36 FRs, 8 user stories) |
| Command 21: clarify | ✅ Done⁷ — 3 Q&As, `specs/004-connect-profile-settings/spec.md` |
| Command 22: plan | ✅ Done⁸ |
| Command 23: tasks | ✅ Done⁹ |
| Command 24: analyze | ⏭ Skipped¹⁰ |
| Command 25: implement | ⏸ Deferred |

### Command 20: Create Sprint 4 Spec ✅ Done

```
/speckit-specify
```

**Input:**

```
Feature: Connect Page, Profile Pages, and Settings

--- CONNECT PAGE ---

Two tabs: Experts | Network

Experts tab (Riser view — finding Lifters):
- Search bar with filters: industry, expertise area, availability, experience level
- Expert cards in a grid: avatar, name, role, company, expertise tags, match % badge, "Request Session" CTA
- Match % displayed prominently (calculated client-side from user profile for now — real algorithm in Sprint 6)
- Sort options: Best Match, Most Sessions, Recently Active
- Lifter verification badge (green checkmark) on verified profiles

Network tab:
- Risers the Lifter has helped (Lifter view)
- Peers with similar trajectories (Riser view) — 5-signal peer matching
- Connection cards: avatar, name, role, shared skills highlighted

--- PROFILE PAGES ---

My Profile (editable):
- Header: avatar (upload), name, role, company, user type badge
- Bio section (editable)
- Skills section: current skills + skills to develop (editable tags)
- Achievement shelf: earned badges displayed as icons
- Activity feed: recent sessions, milestones, level-ups (last 20 items)
- Lifter view adds: expertise areas, availability, verification status badge, total sessions, lives impacted

Public Profile (read-only, shareable via /profile/:username):
- Same layout but no edit controls
- Shows only public information

--- SETTINGS PAGE ---

Sections:
1. Account: name, email (read-only from Clerk), avatar, username
2. Career (Risers): update current role, goal role, skills
3. Expertise (Lifters/Dual): update expertise areas, bio, availability
4. Notifications: per-category toggles (Session reminders, Progress updates, Match suggestions, Platform announcements), quiet hours, digest preferences
5. Privacy: profile visibility (public/connections only), show/hide specific stats
6. Plan & Billing: current plan (Free/Pro/Pro+), usage stats, upgrade CTA (Razorpay integration in Sprint 6)
7. Data & Privacy (GDPR / DPDP Act compliance):
   - "Download my data" — exports all user PII and activity as a JSON file (right to data portability)
   - "Delete my account" — hard delete of all PII after typed confirmation. Must delete: user record, profile, consent_records, sessions (anonymise rather than delete if session has a counterparty), activity feed. Write an audit_log entry for the deletion event.
   - "Withdraw consent" — withdraws onboarding consent; updates consent_records.withdrawn_at
8. Danger Zone: delete account CTA (links to Data & Privacy section above, does not duplicate logic)
```

### Command 21: Clarify Sprint 4 ✅ Done

```
/speckit-clarify
```

### Command 22: Plan Sprint 4 ✅ Done

```
/speckit-plan
```

### Command 23: Generate Sprint 4 Tasks ✅ Done

```
/speckit-tasks
```

### Command 24: Analyze Sprint 4 ⏭ Skipped

```
/speckit-analyze
```

### Command 25: Implement Sprint 4 ⏸ Deferred

```
/speckit-implement
```

---

## Phase 5 — Sprint 5: Sessions + Activity Feed + Lifter Verification

| Step | Status |
|------|--------|
| Command 26: specify | ✅ Done — `specs/005-sessions-video-verification/spec.md` (42 FRs, 8 user stories) |
| Command 27: clarify | ✅ Done¹¹ |
| Command 28: plan | ✅ Done¹² |
| Command 29: tasks | ✅ Done¹³ |
| Command 30: analyze | ✅ Done¹⁴ |
| Command 31: implement | ⏸ Deferred |

### Command 26: Create Sprint 5 Spec ✅ Done

```
/speckit-specify
```

**Input:**

```
Feature: Session Booking Flow, Video Sessions, Activity Feed, and Lifter Verification

--- SESSION BOOKING FLOW (6 steps) ---

Entry point: "Request Session" button on expert card or profile.

Step 1 — Topic selection:
- Free text topic input (max 200 chars)
- Suggested topics based on expert's declared expertise (tag chips)

Step 2 — Calendar:
- Show Lifter's available slots for the next 14 days
- Slots are 60 minutes by default
- Timezone shown and adjustable (user's local timezone)
- Slots already booked are greyed out

Step 3 — Message:
- Optional note to the Lifter (max 500 chars)
- Prompt: "Share your context — what are you hoping to get from this session?"

Step 4 — Confirmation screen:
- Summary: expert, topic, date/time, message preview
- "Submit Request" CTA

Step 5 — Post-submission state:
- "Request sent to [Lifter name]" confirmation
- Lifter has 48 hours to accept/decline
- Riser sees session in "Pending" state in their upcoming sessions

Step 6 — Lifter Accept/Decline:
- Lifter gets notification with session request details
- Accept → session moves to SCHEDULED, both get confirmation + calendar link
- Decline → Riser notified, session CANCELLED

--- VIDEO SESSION ---

In-session screen (using 100ms SDK):
- Video tiles (Lifter + Riser)
- In-call chat panel (right side desktop / bottom sheet mobile)
- Controls: mute, camera off, end call
- Audio-only fallback mode (auto-triggered at <1Mbps)
- Session timer visible

Post-session:
- Both users prompted with feedback form immediately after call ends
- Riser feedback: star rating (1-5), free text, "Would you request again?" (yes/no)
- Lifter feedback: star rating, "Did the Riser come prepared?" (yes/no), free text

--- ACTIVITY FEED ---

- Global feed on Home page right sidebar (already scoped in Sprint 3 as stub)
- Full feed page at /activity
- Event types: session_completed, badge_earned, milestone_reached, level_up, verification_approved, streak_milestone
- Each event: icon, description, relative timestamp, link to relevant resource

--- LIFTER VERIFICATION FLOW ---

Admin-facing (simple internal tool or admin route, not a full admin panel):
- Queue of pending verification applications
- Each application shows: profile details, LinkedIn URL, bio, expertise claims, automated score (0-100)
- Score breakdown: LinkedIn (25%) + experience cross-ref (25%) + NLP bio quality (20%) + experience depth (15%) + duplicate check (pass/fail)
- Actions: Approve | Request More Info | Reject
- Auto-approve if score ≥ 80, auto-reject if score < 30, manual review 30-79
- Every Approve / Reject / Request More Info action MUST write an audit_log entry: actor_user_id (admin), action (verification_approved | verification_rejected | verification_info_requested), entity_type=lifter_verification, entity_id, timestamp

Score calculation for this sprint: simplified scoring (no real NLP) — use heuristics:
- LinkedIn URL provided = 25pts
- Bio length 100-500 chars = 20pts
- Experience > 10 years = 15pts, 5-10 years = 10pts
- No duplicate email = 15pts (pass/fail)
- Expertise areas ≥ 3 = 25pts

--- SESSION REMINDER JOBS (BullMQ) ---

Automated reminders at T-24h, T-1h, T-15min before each session. Jobs MUST be:
- Idempotent: keyed on (session_id + reminder_type) — sending the same reminder twice MUST be a no-op
- Retryable: max 3 attempts, exponential backoff
- Dead-lettered: failed jobs after max retries route to dead-letter queue and trigger a monitoring alert
- No PII in job logs — log session_id and reminder_type only
```

### Command 27: Clarify Sprint 5 ✅ Done

```
/speckit-clarify
```

> 3 Q&As answered on 2026-04-17 (all recommendations accepted). Applied to `specs/005-sessions-video-verification/spec.md` Clarifications section, FR-010, FR-011, and Assumptions.
> - Q1: Lifter reviews PENDING requests on unified `/sessions` page (role-aware Accept/Decline CTAs)
> - Q2: Frontend polls `/api/notifications` + `/api/sessions` every 30s — no SSE/WebSocket in Sprint 5
> - Q3: No notification bell or unread-count badge in Sprint 5 nav bar

### Command 28: Plan Sprint 5 ✅ Done

```
/speckit-plan
```

> 7 research decisions + 9 implementation phases. Output: `specs/005-sessions-video-verification/research.md`, `data-model.md`, `contracts/` (6 files: sessions, feedback, notifications, activity, verification, admin), `quickstart.md`, `plan.md`.
> - 1 new npm package: `@100mslive/react-sdk` (frontend only, dynamically imported to video room route)
> - 4 DB schema changes: `sessions` +6 cols, `users.is_admin`, 3 new tables (`session_feedback`, `lifter_verifications`, `in_app_notifications`)
> - 2 new BullMQ job types: `session-reminder` (idempotent via jobId), `session-expiry`
> - Phase A (Foundation) → Phase H (Admin Queue) → Phase I (Polish). Constitution Check all 14 principles ✅

### Command 29: Generate Sprint 5 Tasks ✅ Done

```
/speckit-tasks
```

> Output: `specs/005-sessions-video-verification/tasks.md` — 89 tasks (T001–T089) across 11 phases; TDD-ordered test tasks before each story; 8 user stories + Polish phase. MVP = US1+US2 (Phases 1–4, T001–T041).

### Command 30: Analyze Sprint 5 ✅ Done

```
/speckit-analyze
```

> 0 CRITICAL, 2 HIGH, 5 MEDIUM, 2 LOW. All 9 issues remediated. Tasks grew from 89 → 93 (T090–T093 added). Key fixes:
> - C1 (HIGH): Added T090+T091 — `GET /api/notifications` + `PATCH /api/notifications/read` backend route was missing
> - C2 (HIGH): Added T092 — Home page not wired to ActivityFeedSidebar (FR-026 had zero Home page task)
> - C3 (MEDIUM): Added T093 — nav.config.ts update for /sessions and /activity (Constitution V)
> - A1 (MEDIUM): FR-027 clarified — `session_reminder` is in_app_notifications ONLY, not activity_feed
> - I1 (MEDIUM): SC-002 amended — "within 30s" impossible with 30s polling; reworded to "5s insert, poll-bounded visibility"
> - A2/C4/U1/A3: T031/T043/T063 amended; late-join edge case added to spec

### Command 31: Implement Sprint 5 ⏸ Deferred

```
/speckit-implement
```

---

## Phase 6 — Sprint 6: AI + Payments + Polish

| Step | Status |
|------|--------|
| Command 32: specify | ✅ Done — `specs/006-ai-payments-gamification/spec.md` (45 FRs, 6 user stories) |
| Command 33: clarify | ✅ Done¹⁶ |
| Command 34: plan | ✅ Done¹⁷ — `specs/006-ai-payments-gamification/plan.md` |
| Command 35: tasks | ✅ Done¹⁸ — `specs/006-ai-payments-gamification/tasks.md` (87 tasks after remediation) |
| Command 36: analyze | ✅ Done¹⁹ — 11 findings, all remediated; T085–T087 added |
| Command 37: implement | ⏸ Deferred |

### Command 32: Create Sprint 6 Spec ✅ Done

```
/speckit-specify
```

> Output: `specs/006-ai-payments-gamification/spec.md` — 45 FRs, 6 user stories (P1–P6), 10 SCs, 10 edge cases. Zero NEEDS CLARIFICATION. Checklist all-pass.

**Input:**

```
Feature: Pulse AI Engine, Real Matching Algorithm, Career Trajectory AI, Gamification System, and Razorpay Payments

--- PULSE AI ENGINE ---

Event-driven, proactive insight generation (not a chatbot).

8 insight types:
1. nudge — "You haven't requested a session in 2 weeks"
2. session_prep — "Your session with Rajesh is tomorrow — here are prep notes"
3. progress_summary — "This week: 2 sessions, 1 milestone, XP gained"
4. match_suggestion — "New expert matches your goal role — 94% match"
5. resource_recommendation — "Based on your skills gap, this article may help"
6. milestone_alert — "You're 80% to your next milestone"
7. streak_celebration — "7-day streak! 1.2x XP multiplier active"
8. next_step_guidance — "To reach Senior PM, your next step is..."

Delivery rules:
- Max 3 insights per page visit
- Max 2 push notifications per day
- Respect quiet hours (default 10PM-8AM)
- Generated via Gemini 2.5 Pro (Vertex AI) on Cloud Pub/Sub events
- SLA: insight generated and delivered <10 seconds of triggering event

--- REAL MATCHING ALGORITHM ---

8-signal weighted scoring:

Signal | Weight:
- Skill match (Riser's desired skills vs Lifter's expertise) | 30%
- Experience relevance (Lifter's career path proximity to Riser's goal) | 20%
- Role proximity (how close Lifter's peak role is to Riser's goal role) | 15%
- Industry match | 10%
- Learning style compatibility | 10%
- Availability alignment | 8%
- Engagement level (Lifter's response rate, session completion rate) | 5%
- Growth trajectory similarity | 2%

Pre-compute match scores nightly for all Riser-Lifter pairs and cache in Redis.
Serve cached scores in <200ms.
Recalculate on: profile update, new session completed, new skills added.

--- CAREER TRAJECTORY AI ---

On first onboarding (or on-demand refresh):
- Call Gemini 2.5 Pro with: current role, current skills, goal role, years of experience, industry
- Generate: 4-6 milestones on the path from current → goal role
- Each milestone: name, description, estimated time, skills to develop, recommended actions
- Store trajectory in DB, display on Rise page
- SLA: <60 seconds end-to-end
- Show loading state with progress indicator during generation

Lifter Legacy Trajectory:
- Generated from: expertise areas, sessions completed, impact goal
- 4-6 legacy milestones (e.g., "First 10 sessions", "Mentored first promoted Riser")

--- GAMIFICATION SYSTEM ---

Riser XP System:
- Actions and XP: complete session (+100), receive feedback (+20), update profile (+10), 7-day login streak (+50/day), reach milestone (+200), refer a friend (+150)
- Level thresholds: Starter (0), Explorer (500), Climber (1500), Achiever (3000), Trailblazer (6000), Visionary (10000), Luminary (16000), Legend (25000+)
- Streak multipliers: 7 days = 1.2x, 21 days = 1.5x (applied to all XP earned that day)
- Daily caps: max 5 session completions count per day for XP

10 Riser Badges: First Session, 5 Sessions, 10 Sessions, First Milestone, First Streak, 7-Day Streak, 21-Day Streak, Profile Complete, First Review Given, Referred a Friend

Lifter Metrics (not XP-based):
- Lives Impacted (unique Risers helped)
- Value Created (sum of session values × 0.85)
- Return Rate (% of Risers who book again)
- Legacy Score (composite: 40% sessions + 30% return rate + 20% avg rating + 10% streak)
- Lifter Levels: Mentor (0-24 sessions), Guide (25-99), Champion (100-499), Legend (500+)

--- BACKGROUND JOB RULES (applies to all Sprint 6 jobs) ---

All BullMQ jobs introduced in this sprint MUST follow constitution Principle XI:
- XP grant job: idempotency key = (user_id + action_type + source_entity_id). The same action MUST never grant XP twice. Check for existing grant before writing.
- Matching recompute job: idempotency key = (riser_id + lifter_id + triggered_by). Nightly batch job must be safe to re-run.
- Pulse AI delivery job: idempotency key = (user_id + insight_type + triggering_event_id). The same insight MUST never be delivered twice.
- All jobs: max 3 retries, exponential backoff, dead-letter queue on exhaustion, no PII in logs.

--- RAZORPAY PAYMENTS ---

Session payments:
- Riser pays session value at booking confirmation
- Razorpay order created server-side, checkout opened client-side
- On payment success webhook: session status updated to SCHEDULED
- On payment failure: session stays PENDING, user shown retry option
- HMAC webhook validation required (no card data stored)
- PCI-DSS compliant — never log or store raw payment details

Subscription plans (Free / Pro / Pro+):
- Free: 1 session/month, standard matching
- Pro: 5 sessions/month, priority matching, session recordings
- Pro+: Unlimited sessions, AI trajectory refresh on-demand, dedicated support
- Subscription managed via Razorpay Subscriptions API
- Plan shown and upgradeable from Settings > Plan & Billing

Receipts:
- Auto-generated PDF receipt emailed after each session payment
- Accessible from Settings > Billing History

Payment Audit Logging:
All payment events MUST write an audit_log entry (no card data, no PII beyond user_id). Required events:
- payment_initiated: user_id, order_id, amount, timestamp
- payment_success: user_id, order_id, razorpay_payment_id, amount, timestamp
- payment_failure: user_id, order_id, failure_reason, timestamp
- subscription_created: user_id, plan, razorpay_subscription_id, timestamp
- subscription_cancelled: user_id, plan, reason, timestamp
- refund_issued: user_id, order_id, amount, timestamp
Webhook handler MUST validate HMAC signature before writing any audit entry.
```

### Command 33: Clarify Sprint 6 ✅ Done

```
/speckit-clarify
```

> 3 Q&As answered on 2026-04-17 (all recommendations accepted). Applied to `specs/006-ai-payments-gamification/spec.md`.
> - Q1: Session value = platform-wide constant (`libs/constants/session-value.ts`); per-Lifter pricing out of scope
> - Q2: Pulse insights replace Priority Actions section on Home page; section renamed "Pulse Insights"
> - Q3: "Max 3 per page visit" = per HTTP request; server tracks impressions for idempotency

### Command 34: Plan Sprint 6 ✅ Done

```
/speckit-plan
```

> 6 research decisions in research.md; contracts for gamification-api, payments-api, matching-api, pulse-api, trajectory-api; data-model.md (ALTER users + profiles; 6 new tables); quickstart.md (5 seeded users + 6 smoke test scenarios); plan.md (9 phases A–I, all 14 constitution principles ✅).
> - 3 new backend npm packages: `razorpay`, `@google-cloud/vertexai`, `@google-cloud/pubsub` (zero frontend packages)
> - Phase A (Foundation) → B (XP Engine) → C (Badges + Lifter Metrics) → D (Razorpay Payments) → E (Subscriptions + Billing) → F (Trajectory AI) → G (Matching Algorithm: 5→8 signals) → H (Pulse AI) → I (Polish)

### Command 35: Generate Sprint 6 Tasks ✅ Done

```
/speckit-tasks
```

> Output: `specs/006-ai-payments-gamification/tasks.md` — 84 tasks (T001–T084) across 9 phases; TDD-ordered test tasks before each story's implementation; 6 user stories (US1–US6) + Polish phase. MVP = US1+US2 (Phases 1–4, T001–T045).
> - Phase 1: Setup (T001 — 3 npm packages)
> - Phase 2: Foundational (T002–T020 — 6 schema files, migration, 5 constants, 5 Zod types, seed)
> - Phase 3 (US1): Gamification — 17 tasks (T021–T037)
> - Phase 4 (US2): Razorpay Payments — 8 tasks (T038–T045)
> - Phase 5 (US3): Subscriptions + Billing — 8 tasks (T046–T053)
> - Phase 6 (US4): Trajectory AI — 8 tasks (T054–T061)
> - Phase 7 (US5): Matching Algorithm — 8 tasks (T062–T069)
> - Phase 8 (US6): Pulse AI — 9 tasks (T070–T078)
> - Phase 9: Polish — 9 tasks (T079–T087, including T085–T087 added post-analyze)

### Command 36: Analyze Sprint 6 ✅ Done¹⁹

```
/speckit-analyze
```

**Findings:** 11 total (0 CRITICAL, 4 HIGH, 5 MEDIUM, 2 LOW)

| ID | Severity | Summary | Fix Applied |
|----|----------|---------|-------------|
| A1 | MEDIUM | `trajectorysimilarity` snake_case in data-model.md JSONB example | ✅ Fixed camelCase in data-model.md |
| C1 | HIGH | T049 raw SQL for monthly quota reset (Constitution VII) | ✅ T049 amended — Drizzle ORM |
| D1 | HIGH | T033 "Riser only" / "Lifter only" excludes Dual users (Constitution III) | ✅ T033 amended — Dual user access |
| E1 | HIGH | XP engine built but `grantXp()` never called from any service | ✅ T085 added — trigger wiring |
| E2 | HIGH | Match recompute endpoint exists but auto-trigger not wired (FR-035) | ✅ T086 added — auto-trigger wiring |
| E3 | MEDIUM | SC-002 Razorpay <3s checkout assertion missing from E2E test | ✅ T084 + T039 amended |
| E4 | MEDIUM | BullMQ cron jobs not scheduled (billing.worker, matching.worker) | ✅ T049 + T066 amended with cron registration |
| E5 | MEDIUM | `GET /api/payments/status/:orderId` endpoint not tested | ✅ T039 amended — test case added |
| I1 | LOW | FR-025 "PDF receipt" (no PDF lib in stack — HTML email via Postmark) | ✅ spec.md FR-025 amended |
| I2 | LOW | T025 `checkDailyCap` described as "pure function" (it queries DB) | ✅ T025 amended — pure vs async clarified |
| U1 | MEDIUM | `refund_issued` audit event missing from tasks despite being a MUST | ✅ T087 added — refund webhook + audit log |

### Command 37: Implement Sprint 6 ⏸ Deferred

```
/speckit-implement
```

---

## Branch Convention

Each sprint should be on its own branch:

```
sprint/1-foundation
sprint/2-onboarding
sprint/3-home-rise
sprint/4-connect-profile-settings
sprint/5-sessions-feed-verification
sprint/6-ai-payments-polish
```

Use `/speckit-git-feature` to create branches with the right naming convention.
