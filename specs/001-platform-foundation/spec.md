# Feature Specification: Platform Foundation

**Feature Branch**: `001-platform-foundation`
**Created**: 2026-04-17
**Status**: Draft
**Input**: Foundation — Design System, Config-Driven Navigation, Shared Layouts, and Database Schema

> **Note**: This is an infrastructure sprint. The primary stakeholders are the engineering team.
> "Users" in this spec refers to developers building on top of this foundation and,
> indirectly, the end users who benefit from consistency, compliance, and reliability.

---

## User Scenarios & Testing

### User Story 1 - Consistent Visual Identity Across All Screens (Priority: P1)

A developer building any new screen for LYFTRR uses design tokens to ensure every screen
looks consistent with the brand — correct colours, fonts, spacing — without referencing
a design document each time or hardcoding values.

**Why this priority**: All subsequent sprints depend on having a reusable design foundation.
Without it, every sprint risks visual inconsistency and duplicated style decisions that
become expensive to fix at scale.

**Independent Test**: A developer builds a new screen using only token names (no hardcoded
values) and it renders correctly with LYFTRR brand colours and typography.

**Acceptance Scenarios**:

1. **Given** a developer applies the surface token to a component background, **When** the
   component renders, **Then** it displays the correct LYFTRR dark background colour
2. **Given** the brand primary colour token is updated in one place, **When** any component
   using that token renders, **Then** it reflects the new value without individual component edits
3. **Given** a developer attempts to use a raw hex colour in a component, **When** the
   linter runs, **Then** it flags the violation as an error

---

### User Story 2 - Navigation Without Touching Component Code (Priority: P1)

A developer needs to add a new section to the app's navigation. They update a single
configuration file — not any navigation component — and the new item appears in the
correct place for the correct user types (Riser, Lifter, or both).

**Why this priority**: Config-driven navigation is foundational for all 5 core pages.
If each sprint hardcodes nav items, the platform will have inconsistent navigation
and role-based visibility bugs.

**Independent Test**: Adding a nav item to the config file with `roles: riser` makes it
appear for Risers and not for Lifters — with zero changes to navigation component files.

**Acceptance Scenarios**:

1. **Given** a nav item is configured with `roles: riser`, **When** a Riser is logged in,
   **Then** the item appears in their sidebar and bottom nav
2. **Given** the same nav item with `roles: riser`, **When** a Lifter is logged in,
   **Then** the item does not appear in their navigation
3. **Given** a nav item has a badge configured, **When** the page renders, **Then** the
   badge appears without any changes to navigation component code

---

### User Story 3 - Predictable Page Structure at Every Breakpoint (Priority: P2)

A developer building any new page uses shared layout shells to get the correct
three-column desktop structure and single-column mobile structure automatically.

**Why this priority**: Without shared layouts, every page sprint independently implements
responsive structure, leading to inconsistencies and duplicated effort.

**Independent Test**: Wrapping content in AppShell renders correctly at all four
breakpoints — mobile, tablet, desktop, and wide desktop.

**Acceptance Scenarios**:

1. **Given** a page uses AppShell, **When** viewed on a screen wider than 900px,
   **Then** it renders: left sidebar (240px) + main content (flex) + optional right sidebar (300px)
2. **Given** a page uses AppShell, **When** viewed on a screen narrower than 600px,
   **Then** it renders as a single column with a bottom navigation bar (68px)
3. **Given** a rightSidebar slot is not provided, **When** the layout renders on desktop,
   **Then** the main content expands to fill the available space

---

### User Story 4 - Reusable UI Primitives for All Features (Priority: P2)

A developer building features composes screens using pre-built, accessible UI components
(Button, Card, Badge, Avatar, Skeleton) that are consistent, accessible, and theme-aware.

**Why this priority**: Without shared primitives, every sprint re-implements the same
components differently, creating visual inconsistency and accessibility gaps.

**Independent Test**: A complete feature card can be built using only Button, Card, Badge,
and Avatar primitives without any custom styles.

**Acceptance Scenarios**:

1. **Given** a Button is rendered with `loading: true`, **When** displayed, **Then** it
   shows a loading indicator and does not respond to clicks
2. **Given** a Badge uses the `cyan` variant, **When** rendered, **Then** it displays
   in the Riser accent colour
3. **Given** an Avatar has no image URL, **When** rendered, **Then** it displays the
   user's initials as a fallback

---

### User Story 5 - Data Structure Ready for All Features (Priority: P1)

All core data tables are created and versioned so that every subsequent sprint can
immediately store and retrieve user, profile, session, consent, and audit data
without setting up their own tables.

**Why this priority**: Every sprint from Sprint 2 onwards writes data. Without this
schema foundation, no feature can be built or tested end-to-end.

**Independent Test**: All migrations run on a fresh database with zero errors and all
8 tables are queryable with correct constraints enforced.

**Acceptance Scenarios**:

1. **Given** migrations are run on a fresh database, **When** complete, **Then** all 8
   tables exist with correct columns, types, and foreign key constraints
2. **Given** a user record is deleted, **When** cascade rules are evaluated, **Then**
   related profile and consent records are handled per the defined cascade policy
3. **Given** an audit log entry is inserted, **When** any code attempts to update that
   row, **Then** the database rejects the operation

---

### User Story 6 - Privacy Compliance Infrastructure from Day One (Priority: P1)

The platform captures user consent before any personal data is collected and maintains
an immutable audit trail of all privileged actions — meeting DPDP Act 2023 and GDPR
requirements from the first line of production data.

**Why this priority**: Privacy compliance cannot be retrofitted. Consent records and
audit trails must exist before any personal data is written — both are legal requirements.

**Independent Test**: A consent record can be created with all required fields. An audit
log entry can be created and all subsequent modification attempts are rejected.

**Acceptance Scenarios**:

1. **Given** consent is collected from a user, **When** the record is written, **Then**
   it contains: user ID, purpose, privacy notice version, and timestamp
2. **Given** a privileged action occurs (e.g., verification decision), **When** the
   action completes, **Then** an audit log entry exists recording: actor ID, action
   type, affected entity, and timestamp
3. **Given** an audit log entry exists, **When** any system attempts to modify it,
   **Then** the operation is rejected by the database

---

### User Story 7 - Abuse-Resistant API Endpoints from Launch (Priority: P2)

Every backend endpoint is protected by rate limiting so the platform cannot be
overwhelmed by automated abuse. Over-limit requests receive a clear, standard response
that tells the caller when to retry.

**Why this priority**: Rate limiting is a SOC 2 control. Adding it after launch requires
modifying every endpoint and risks production incidents during rollout.

**Independent Test**: Sending requests exceeding the defined per-route threshold within
one minute consistently returns HTTP 429 with a Retry-After header.

**Acceptance Scenarios**:

1. **Given** 6 sign-in attempts from one IP within 60 seconds, **When** the 6th attempt
   arrives, **Then** the response is HTTP 429 with a Retry-After header
2. **Given** an authenticated user sends 101 general API requests in 60 seconds,
   **When** the 101st request arrives, **Then** the response is HTTP 429
3. **Given** a rate-limited caller waits for the Retry-After duration, **When** they
   send the next request, **Then** it is processed normally

---

### Edge Cases

- A nav config item references a role that does not exist — must fail at startup validation, not silently render incorrectly
- A migration fails mid-run — must be transactional and roll back completely; no partial state in the database
- A developer imports a third-party auth SDK directly in feature code — linting must flag this as a build error
- A developer reads `process.env` directly outside `config.ts` — linting must flag this as a build error
- An audit log insert fails — the action that triggered it must also fail; audit logging is non-optional
- The consent notice version changes — existing records retain the version they were collected under; new records use the current version

---

## Requirements

### Functional Requirements

- **FR-001**: The system MUST provide a complete set of named design tokens covering colour, typography, spacing, border radius, and breakpoints defined in a single source of truth
- **FR-002**: No raw colour, spacing, or typography values MUST appear in component code — all values MUST reference named tokens; enforced via custom ESLint and Stylelint rules that flag violations in the developer's IDE in real time and fail the CI lint step on any PR
- **FR-003**: Navigation items MUST be driven entirely by a single configuration file; adding, removing, or reordering items MUST require zero changes to navigation component code
- **FR-004**: Each navigation item MUST declare the user roles (Riser, Lifter, Both, All) that can see it, and visibility MUST be enforced at render time
- **FR-005**: The shared AppShell layout MUST render a three-column structure on desktop (>900px) and a single-column structure with bottom navigation on mobile (<600px)
- **FR-006**: AppShell MUST accept a main content slot and an optional right sidebar slot
- **FR-007**: The Button component MUST support primary, secondary, and ghost variants; all standard sizes; and a loading state that disables interaction
- **FR-008**: Card, Badge, Avatar, and Skeleton components MUST be available and accessible (WCAG 2.1 AA) for use in all subsequent sprints
- **FR-009**: All database tables MUST be created via versioned migration files that run cleanly on a fresh database and are safe to re-run
- **FR-010**: The consent_records table MUST record: user ID, purpose (enum), privacy notice version, consent timestamp, and optional withdrawal timestamp
- **FR-011**: The audit_logs table MUST be append-only — enforced via a PostgreSQL trigger that raises an exception on any UPDATE or DELETE attempt at the database level, preventing bypass via direct DB access or ORM
- **FR-012**: All shared API request/response types and validation schemas MUST be defined in a single shared library imported by both frontend and backend; duplication is prohibited
- **FR-013**: All shared constants (XP thresholds, session status values, skills taxonomy, level names, badge definitions) MUST live in a single shared constants library
- **FR-014**: All environment configuration MUST be accessed through a dedicated config module per application; direct environment variable access in feature code MUST be flagged as a linting error
- **FR-015**: All authentication operations (get current user, verify token, get session) MUST go through a single auth adapter; direct third-party auth SDK imports in feature code MUST be flagged as a linting error
- **FR-016**: All backend API endpoints MUST enforce rate limiting with thresholds defined per route category; rate limit counters MUST be stored in Redis (the same instance used for BullMQ) so limits are enforced correctly across multiple backend instances and survive process restarts
- **FR-017**: All over-limit responses MUST return HTTP 429 with a `Retry-After` header indicating when the caller may retry
- **FR-018**: The backend MUST include a structured logging middleware registered globally so every route automatically emits: request ID, user ID (no PII), HTTP method, path, status code, and response duration. Log format MUST be machine-readable (JSON). This is set up once in Sprint 1 and inherited by all subsequent routes.
- **FR-019**: The CI/CD pipeline MUST automatically run lint, type-check, test, and build on every pull request and report pass/fail. Staging deployment in Sprint 1 is triggered manually; automated deployment will be configured in a subsequent sprint once the VM deploy target and credentials are finalised. *(FR-020 merged here — 2026-04-17: duplicate requirement removed)*

### Key Entities

- **DesignToken**: A named variable mapping a semantic label (e.g., `color-surface-card`) to a concrete visual value. Defined once in a single config file, referenced everywhere in component code.
- **NavItem**: A configuration entry declaring: icon, label, destination path, visible roles, and optional badge. Owned by config, never by component code.
- **User**: Core identity record. Holds authentication provider ID, email, name, avatar, and user type (riser/lifter/both). The anchor record for all other user data.
- **Profile**: Extended user data including bio, career information, skills, and goals. Linked 1:1 to User.
- **Session**: A mentoring engagement between a Riser and a Lifter. Progresses through a defined state machine (PENDING → ACCEPTED → SCHEDULED → IN_PROGRESS → COMPLETED / CANCELLED / EXPIRED / NO_SHOW).
- **VerificationStatus**: Tracks the approval state of a Lifter's profile verification (pending / approved / rejected) along with score and review timestamp.
- **ConsentRecord**: Legal evidence that a user gave informed consent for a specific data collection purpose. Required before any personal data is stored. Contains purpose, privacy notice version, and timestamps.
- **AuditLog**: An immutable record of a privileged action. Captures actor, action type, affected entity, and timestamp. Append-only by database constraint.

---

## Success Criteria

### Measurable Outcomes

- **SC-001**: Custom ESLint and Stylelint rules catch 100% of raw colour, spacing, or font values in component code — violations are flagged in the IDE and fail CI; zero manual review required to enforce the token rule
- **SC-002**: Adding a new navigation item requires changes to exactly one configuration file and zero component files — verified by code review checklist
- **SC-003**: All database migrations complete on a clean database in under 30 seconds with zero errors
- **SC-004**: The consent and audit schema is in place before any personal data can be written — verified by schema constraint tests that reject writes without valid consent and audit records
- **SC-005**: 100% of backend API endpoints enforce rate limiting — verified by an automated test that exceeds each route's threshold and confirms HTTP 429
- **SC-006**: Every pull request CI run (lint, type-check, test, build) completes within 10 minutes of opening; staging deployment is manual in Sprint 1
- **SC-007**: Zero TypeScript type definitions are duplicated between frontend and backend — verified by a shared-type linting rule

---

## Clarifications

### Session 2026-04-17

- Q: How should audit_logs append-only enforcement be implemented? → A: PostgreSQL trigger that raises an exception on any UPDATE or DELETE at the database level (cannot be bypassed by application code or direct DB access)
- Q: What backing store should the rate limiter use in Sprint 1? → A: Redis-backed using the same Redis instance as BullMQ — correct across multiple instances and survives restarts
- Q: Should structured logging middleware be set up in Sprint 1 or deferred? → A: Sprint 1 — set up once globally so all subsequent routes inherit it automatically
- Q: How should design token usage be enforced in component code? → A: Custom ESLint + Stylelint rules — flags violations in IDE in real time and fails the CI lint step
- Q: What is the staging deployment target for Sprint 1 CI/CD? → A: Manual deploy only — CI validates (lint, type-check, test, build) on every PR; automated staging deployment deferred to a later sprint

---

## Assumptions

- Clerk authentication is already integrated in the project; this sprint wraps it in an adapter but does not change the authentication flow
- The monorepo structure (`apps/frontend`, `apps/backend`, `libs/`) is already in place and both apps are buildable
- A PostgreSQL instance is accessible in the development environment for running migrations
- CI/CD uses GitHub Actions; no other CI provider is in scope for this sprint
- The design token values are final for MVP; post-launch brand changes are a separate initiative
- All 8 tables defined in this sprint are the complete initial schema; additional tables will be added in later sprints via new migration files
- The audit_logs `action` enum will be extended in later sprints as new auditable actions are introduced; this sprint establishes the table structure and append-only constraint only
- The skills taxonomy (50 common skills for MVP) is defined in this sprint as a static constant; AI-enhanced taxonomy is out of scope
