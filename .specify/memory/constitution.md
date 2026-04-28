<!--
SYNC IMPACT REPORT
==================
Version change: [TEMPLATE] → 1.0.0
Type of bump: MINOR (initial ratification — all principles new)

Principles added (14 total):
  I.    Impact Over Revenue
  II.   AI Enhances, Never Replaces
  III.  Three User Types — No Assumptions
  IV.   Mobile-First, India-Optimised
  V.    Config-Driven Navigation
  VI.   Global Design Tokens and Theme Management
  VII.  Data Integrity via PostgreSQL + ORM
  VIII. Compliance-First (GDPR, DPDP Act 2023, SOC 2, ISO 27001 Readiness)
  IX.   Graceful Degradation
  X.    Shared Type Contracts (Frontend ↔ Backend)
  XI.   Background Job Design
  XII.  Rate Limiting and Abuse Prevention
  XIII. Clean Code and Shallow Nesting
  XIV.  Test-Driven Development (NON-NEGOTIABLE)

Principles removed: None (initial ratification)

Templates status:
  ✅ .specify/templates/plan-template.md
     Constitution Check section is generic "[Gates determined based on constitution
     file]" — no update needed; plans will derive gates dynamically.
  ✅ .specify/templates/spec-template.md
     No constitution-specific tokens; specs will inherit TDD, compliance, and
     shared-type requirements through prompting.
  ⚠  .specify/templates/tasks-template.md
     Line: "Tests are OPTIONAL - only include them if explicitly requested"
     CONFLICTS with Principle XIV (TDD NON-NEGOTIABLE). Tests must always be
     included. Recommend updating this line to: "Tests are MANDATORY per
     constitution Principle XIV (TDD). Always include test tasks."
     — Deferred: requires spec-kit maintainer review before modifying template.

Deferred TODOs:
  - TODO(RATIFICATION_DATE): Set to 2026-04-17 (today, first ratification).
  - TODO(tasks-template): Update test optionality language to reflect TDD mandate.
-->

# LYFTRR Constitution

## Core Principles

### I. Impact Over Revenue

All features MUST be framed around lives changed, not transactions completed.
Language across the entire product must follow the LYFTRR terminology guide:

- "session value" — NOT "price" or "rate"
- "request a session" — NOT "book", "buy", or "purchase"
- "value created" — NOT "revenue" or "earnings"
- "lives impacted" — NOT "customers" or "clients"
- "platform contribution" — NOT "platform fee"
- "returning Risers" — NOT "repeat clients"

Any copy, error message, notification, or UI label that uses transactional language
is a PR blocker. This principle reflects the company mission: growth through human
connection, not a marketplace.

### II. AI Enhances, Never Replaces

Pulse AI MUST provide contextual, proactive insights — it is not a chatbot and MUST
NOT be implemented as one. Every AI-generated output (trajectory, match explanation,
nudge, session prep) MUST include a human-readable rationale so the user understands
why the insight was generated.

Performance SLAs (non-negotiable):
- Career trajectory generation: end-to-end < 60 seconds
- Matching score serving: < 200ms (pre-computed, cached)
- Pulse insight delivery: < 10 seconds from triggering event

AI MUST never make irreversible decisions autonomously. Verification approvals,
session confirmations, and payment actions MUST always have a human in the loop.

### III. Three User Types — No Assumptions

The platform serves three distinct user types:
- **Riser** (cyan #4ECDC4) — growth-focused, early to mid-career
- **Lifter** (gold #f59e0b) — impact-focused, senior expert
- **Dual** (purple #a855f7) — both simultaneously

Every feature, component, API endpoint, and notification template MUST handle all
three states. Code MUST NOT assume a user is only one type. User type is determined
at runtime from the user record — never hardcoded in feature logic. Dual users MUST
be able to toggle between "My Growth" and "My Impact" views without a page reload.

### IV. Mobile-First, India-Optimised

All UI MUST be designed mobile-first and meet the following performance and
accessibility standards:

- WCAG 2.1 Level AA on all pages (Lighthouse accessibility score ≥ 95)
- Page weight: < 500KB per route (compressed)
- LCP: < 2.5s on 4G India network conditions
- Cold start (mobile): < 2s

Infrastructure choices that enforce this:
- Video: 100ms (India PoPs, WebRTC, JIT token generation)
- Payments: Razorpay with full UPI support
- CDN: Cloudflare India edge nodes
- Responsive breakpoints: < 600px (mobile), 600–900px (tablet),
  901–1200px (desktop), > 1200px (desktop large)

### V. Config-Driven Navigation

The sidebar (240px desktop) and bottom nav bar (68px mobile) MUST be driven by a
single navigation config object (`nav.config.ts`). Adding, removing, or reordering
a navigation section MUST never require touching a nav component directly.

Each nav item in the config MUST declare: icon, label, href, and `roles` (which
user types see it: `riser | lifter | both | all`). Badge support MUST be
config-driven. Any hardcoded nav item in a component is a PR blocker.

### VI. Global Design Tokens and Theme Management

All visual decisions — colours, typography, spacing, shadows, border radii,
breakpoints — MUST be defined as Tailwind CSS custom properties (design tokens)
in a single source of truth: `tailwind.config.ts` + `globals.css`.

Rules:
- No hardcoded hex values, pixel values, or font names in component code. Always
  reference a token (e.g., `text-accent-cyan`, `bg-card`, `rounded-card`).
- Theming (dark/light or brand variants) MUST be achievable by swapping token
  values only — no component code changes required.
- Token naming MUST be semantic — describes intent, not appearance:
  `color-surface-elevated` ✅ / `color-gray-800` ❌
- Any new colour, spacing value, or typography style introduced in a PR MUST first
  be added as a named token. Raw values in components are a PR blocker.

Reference tokens (from design system):
- Backgrounds: `bg-base` (#121212), `bg-card` (#1c1c1e), `bg-elevated` (#2c2c2e)
- Accents: `accent-cyan` (#4ECDC4), `accent-gold` (#f59e0b), `accent-green`
  (#22c55e), `accent-purple` (#a855f7), `accent-red` (#ef4444)
- Display font: Montserrat (700/800/900) · Body font: Inter (400/500/600/700)

### VII. Data Integrity via PostgreSQL + ORM

PostgreSQL (Cloud SQL) is the single source of truth for all application state.
Redis is for cache and job queuing only — it MUST never be the primary store.
pgvector (HNSW index) is used for embedding-based similarity search.
No state MUST be duplicated between the database and cache.

All database access MUST go through Drizzle ORM. Raw SQL (DML: SELECT/INSERT/UPDATE/DELETE)
is forbidden except for pgvector similarity search queries where Drizzle lacks native
support — these MUST be clearly documented with a comment explaining why raw SQL is necessary.

Raw SQL DDL (triggers, custom functions, extensions) is permitted exclusively within
committed Drizzle migration files when the construct cannot be expressed in Drizzle's
TypeScript schema DSL. Each such migration file MUST include a comment explaining
why raw SQL DDL is necessary. Raw DDL executed ad-hoc against production (outside
a reviewed migration file) is forbidden.

Schema changes MUST be made via Drizzle migration files. Ad-hoc SQL migrations
against production are forbidden. Every migration MUST be reviewed as part of the
PR that introduces the schema change.

### VIII. Compliance-First (GDPR, DPDP Act 2023, SOC 2, ISO 27001)

All features MUST be built with compliance as a first-class concern — not a
post-launch retrofit. This principle exists to lay the groundwork for SOC 2 Type II
and ISO 27001 certifications post-launch. Any shortcut that would block certification
is a blocker for the PR.

Specific rules:

**Data & PII:**
- PII (name, email, phone, location, LinkedIn URL, career data) MUST be encrypted
  at rest and in transit. PII MUST never appear in logs in plaintext.
- All user data MUST be stored in India-region infrastructure.
- Every data collection point MUST have a stated purpose, retention period, and
  deletion path documented in the data register.
- Users MUST be able to export all their data and request full deletion
  (right to erasure — GDPR Art. 17 + DPDP Act S.13).

**India DPDP Act 2023:**
- Explicit user consent MUST be obtained before collecting any personal data.
  Consent records MUST be stored with: user ID, timestamp, purpose, and version of
  the privacy notice shown.
- Users MUST be able to withdraw consent at any time from Settings.
- Data breaches MUST be reported to the Data Protection Board of India within
  72 hours of discovery.

**Audit & Secrets:**
- Audit logs MUST be written for all privileged actions: admin approvals,
  verification decisions, payment events, and auth events. Logs are append-only
  and MUST be retained for a minimum of 1 year.
- Secrets MUST never be hardcoded or committed to git. Dev uses `.env` files
  (gitignored); production uses GCP Secret Manager.

**Access Control:**
- Principle of least privilege on all service accounts, database roles, and API keys.
- All third-party data processors (Clerk, Razorpay, 100ms, Postmark) MUST be
  documented in the project's data processing register.

### IX. Graceful Degradation

Every feature that depends on a third-party service MUST define and implement a
fallback behaviour. No feature may show a blank screen or unhandled error when an
external dependency is unavailable.

Required fallbacks per service:
- **AI (Gemini / Vertex AI)**: Show cached result or a "generating..." skeleton.
  MUST never block page render. AI failures MUST be silent to the user, logged
  server-side, and queued for retry.
- **Video (100ms)**: If room creation fails, show a clear "Retry" CTA and offer
  to reschedule. If network degrades mid-session, automatically offer audio-only
  fallback at < 1 Mbps.
- **Payments (Razorpay)**: If checkout fails to open, surface a retry option with
  the order ID preserved. MUST never double-charge. Payment state MUST be
  reconcilable from webhook events alone.
- **Async jobs (BullMQ)**: Failures MUST be retried with exponential backoff (max 3
  attempts). After max retries, route to dead-letter queue and trigger a monitoring
  alert. MUST never silently drop a job.

### X. Shared Type Contracts (Frontend ↔ Backend)

All API request and response types MUST be defined as shared TypeScript types in
`libs/types`. The backend MUST validate all incoming request data against Zod
schemas derived from these shared types. The frontend MUST consume the same types —
no duplicated interface definitions are permitted anywhere in the codebase.

Type drift between frontend and backend is treated as a class of silent critical
bug. Given the complexity of session state machines (PENDING → ACCEPTED →
SCHEDULED → IN_PROGRESS → COMPLETED) and AI payloads, this is non-negotiable.

Any PR that introduces a type defined outside `libs/types` that is consumed by both
frontend and backend is a PR blocker.

### XI. Background Job Design

All BullMQ jobs MUST satisfy the following properties:

- **Idempotent**: Running a job twice with the same input MUST produce the same
  outcome with no side effects. No duplicate notifications, no double XP grants,
  no duplicate emails.
- **Retryable**: Each queue MUST declare an explicit retry count (max 3) and
  exponential backoff strategy.
- **Observable**: Every job MUST log: job ID, queue name, payload summary (no PII),
  start time, completion time or failure reason.
- **Dead-lettered**: Failed jobs after max retries MUST move to a dead-letter queue
  and trigger a monitoring alert. Jobs MUST never be silently dropped.
- **Versioned**: Job payload schema changes MUST be backwards compatible, or MUST
  introduce a new job type. Modifying an existing job schema in place is forbidden
  — it breaks in-flight jobs during deployment.

### XII. Rate Limiting and Abuse Prevention

All public-facing API endpoints MUST enforce rate limiting. Rate limit responses
MUST return HTTP 429 with a `Retry-After` header. Rate limiting is also a SOC 2
control — its absence is a compliance gap.

Required minimums:

| Endpoint category | Limit |
|---|---|
| Auth (sign-in, sign-up, OTP) | 5 req / min per IP |
| AI (trajectory, Pulse insights) | 10 req / min per user |
| Session booking | 20 req / min per user |
| General API (authenticated) | 100 req / min per user |
| General API (unauthenticated) | 20 req / min per IP |

### XIII. Clean Code and Shallow Nesting

Code MUST be written for readability first. Complexity must always be justified.

- **Maximum nesting depth**: 2 levels in any function. A third level MUST be
  extracted into a named function.
- **Early returns**: Guard clauses MUST be used over nested if-else chains.
- **Single responsibility**: Functions MUST do one thing. If a function needs a
  comment to explain what it does, it MUST be split.
- **Maximum function length**: 30 lines. Anything longer MUST be broken into
  smaller named functions.
- **No magic values**: No magic numbers or string literals in logic. Use named
  constants.
- **Naming**: Variable and function names MUST be descriptive enough to read as
  plain English. Abbreviations are forbidden except for universally accepted ones
  (`id`, `url`, `api`, `db`).
- **No dead code**: Commented-out blocks, unused variables, and unreachable branches
  are PR blockers.
- **Centralised constants**: All constants and configuration values MUST be declared
  in `libs/constants` (shared) or `app/constants` (app-specific). Inline literals
  in components are forbidden unless the value is genuinely local and one-off. If
  the same literal appears more than once anywhere in the codebase, it MUST become
  a named constant.
- **Single config module**: All environment-dependent config (API URLs, feature
  flags, third-party keys) MUST be accessed via a single `config.ts` module that
  reads from environment variables. Components and services MUST never read
  `process.env` directly.

### XIV. Test-Driven Development (NON-NEGOTIABLE)

All feature code MUST follow the Red-Green-Refactor cycle. Tests are written first
and MUST fail before implementation begins. No implementation code is written
without a failing test.

- **Unit tests**: All business logic (matching algorithm, gamification XP, session
  state machine, verification scoring, job handlers) MUST be unit tested.
- **Integration tests**: All API endpoints MUST have integration tests covering:
  happy path, validation errors, and auth failure cases.
- **No skipped tests**: Merging code with skipped or commented-out tests is
  forbidden.
- **Coverage minimums**: 80% line coverage on backend business logic; 70% on
  frontend non-UI logic.
- **Observability**: Every backend route MUST emit structured logs (request ID,
  user ID — no PII, status, duration). Every background job MUST log start,
  success, and failure.
- **Lighthouse**: ≥ 95 on all new pages (performance, accessibility, best
  practices, SEO).

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js (App Router), React 19, Tailwind 4, Zustand, React Query |
| Backend | Express + TypeScript |
| Database | PostgreSQL (Cloud SQL) + Drizzle ORM + pgvector |
| Cache & Queue | Redis (BullMQ) — Upstash dedicated TCP in dev, Cloud Memorystore in prod |
| AI | Gemini 2.5 Pro — Google AI Studio in dev, Vertex AI in prod |
| Auth | Clerk (initial phases). Post-launch migration to custom JWT + OAuth planned if volume justifies. Auth logic MUST be isolated behind an auth adapter layer so migration is a config change, not a refactor. |
| Video | 100ms (WebRTC, JIT tokens, India PoPs) |
| Payments | Razorpay (UPI, test mode in dev, live keys in prod) |
| Email | Postmark (sandbox in dev, production server in prod) |
| CDN / WAF | Cloudflare |
| Hosting | VM-based deployment in dev; GCP Cloud Run in prod |
| Infra orchestration | Docker Compose (local) |

## Governance

This constitution supersedes all other practices, guidelines, and tribal knowledge.
When a conflict exists between this document and any other source, this document wins.

**Amendment procedure**:
1. Open a PR with the proposed change to `.specify/memory/constitution.md`.
2. PR description MUST document: what changed, why, and the migration impact on
   existing features and templates.
3. Amendments require explicit sign-off before merge.
4. Version MUST be incremented per semantic versioning rules (see below).

**Versioning policy**:
- MAJOR: Backward-incompatible governance change — removal or redefinition of a
  principle that invalidates existing compliant code.
- MINOR: New principle or section added; material expansion of existing guidance.
- PATCH: Clarification, wording fix, typo, non-semantic refinement.

**Compliance review**:
- All PRs MUST be reviewed against this constitution before merge.
- Complexity violations MUST be justified in the PR description.
- Any intentional deviation from a principle MUST be documented as a `Complexity
  Tracking` entry in the feature's `plan.md`.

**Version**: 1.0.0 | **Ratified**: 2026-04-17 | **Last Amended**: 2026-04-17
