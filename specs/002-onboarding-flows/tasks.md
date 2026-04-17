# Tasks: Onboarding Flows — Riser, Lifter, and Dual User

**Input**: Design documents from `/specs/002-onboarding-flows/`
**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/ ✅

**Tests**: Included — Constitution Principle XIV mandates TDD (non-negotiable). Tests written first, must fail before implementation begins.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (US1–US8)

---

## Phase 1: Setup

**Purpose**: Install new Sprint 2 dependencies into the monorepo

- [ ] T001 Install frontend dependencies in apps/frontend: `react-hook-form @hookform/resolvers @headlessui/react @headlessui/tailwindcss`
- [ ] T002 [P] Install backend dependency in apps/backend: `svix`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: DB schema extension, shared types, and auth adapter extension — MUST complete before any user story work begins

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [ ] T003 Write failing integration test asserting `learning_preferences` and `availability_preferences` tables exist with correct columns + FK constraints after migration 0003 runs in apps/backend/src/db/schema/__tests__/migration-0003.test.ts
- [ ] T004 [P] Add `sessionStyleEnum`, `frequencyPreferenceEnum`, `learningPreferences` table to apps/backend/src/db/schema/onboarding.ts
- [ ] T005 [P] Add `dayOfWeekEnum`, `availabilityPreferences` table to apps/backend/src/db/schema/onboarding.ts
- [ ] T006 [P] Add `target_role`, `target_timeline`, `skills_to_develop`, `expertise_areas` columns to profiles table in apps/backend/src/db/schema/profiles.ts
- [ ] T007 Extend `auditActionEnum` in apps/backend/src/db/schema/audit.ts with `SIGN_IN`, `SIGN_OUT`, `SIGN_UP`, `TOKEN_REFRESH`, `AUTH_FAILURE` values
- [ ] T008 Run `drizzle-kit generate` from apps/backend to produce migration file `0003_onboarding_schema.sql`
- [ ] T009 Run migration 0003 against clean Sprint 1 DB and verify all new tables, columns, and enum values exist (integration test T003 must now pass)
- [ ] T010 Write failing unit tests for all new Zod schemas in libs/types/src/__tests__/onboarding-schemas.test.ts: `LearningPreferencesSchema`, `AvailabilityPreferencesSchema`, `OnboardingStateSchema`, `DualStepDataSchema`, `OnboardingCompleteRequestSchema`, `OnboardingStatusResponseSchema`, `OnboardingConsentRequestSchema`, `ClerkWebhookEventSchema` (valid parses + invalid rejects)
- [ ] T011 Add `LearningPreferencesSchema`, `AvailabilityPreferencesSchema`, `OnboardingStateSchema`, `RiserStepDataSchema`, `LifterStepDataSchema`, `DualStepDataSchema`, `OnboardingCompleteRequestSchema`, `OnboardingStatusResponseSchema`, `OnboardingConsentRequestSchema`, `ClerkWebhookEventSchema` to libs/types/src/index.ts (unit tests T010 must now pass)
- [ ] T012 Write failing unit tests for `adapter.setOnboardingComplete()` and `adapter.logAuthEvent()` in libs/auth/src/__tests__/adapter.test.ts (setOnboardingComplete sets Clerk custom session claim; logAuthEvent writes correct audit_logs row for each of 5 event types)
- [ ] T013 Add `setOnboardingComplete(userId: string): Promise<void>` and `logAuthEvent(event: AuditAuthEventPayload): Promise<void>` to `AuthAdapter` interface and `ClerkAuthAdapter` implementation in libs/auth/src/adapter.ts (unit tests T012 must now pass)

**Checkpoint**: DB migrated, shared types complete, adapter extended — user story work can begin

---

## Phase 3: User Story 1 — Consent Gate (Priority: P1) 🎯 MVP

**Goal**: Block all profile writes behind a DPDP-compliant consent screen; write consent_records row before any personal data is collected

**Independent Test**: New user with no consent record sees consent screen. Checkbox unchecked. Continue disabled. After checking and advancing, consent_records row exists with correct purpose/version/timestamp. Direct URL navigation without consent is blocked.

- [ ] T014 Write failing unit test for `POST /api/onboarding/consent` in apps/backend/src/routes/__tests__/onboarding.consent.test.ts (happy path creates consent record; already-consented returns 409; unauthenticated returns 401; wrong privacyNoticeVersion returns 400)
- [ ] T015 [P] [US1] Write failing unit tests for ConsentStep component in apps/frontend/src/components/onboarding/steps/__tests__/ConsentStep.test.tsx (checkbox unchecked by default; Continue button disabled until checked; onNext called with `{ privacyNoticeVersion: PRIVACY_NOTICE_VERSION }` on advance; onDecline navigates away)
- [ ] T016 [US1] Write `POST /api/onboarding/consent` handler in apps/backend/src/routes/onboarding.ts (validates `OnboardingConsentRequest`, calls `requireConsent()` guard from Sprint 1 consent service, writes `consent_records` row via Drizzle, returns `{ success: true, consentRecordId }`) — T014 must now pass
- [ ] T017 [P] [US1] Write ConsentStep.tsx in apps/frontend/src/components/onboarding/steps/ConsentStep.tsx (RHF form, Zod schema, opt-in checkbox unchecked by default, Continue disabled until checked, reads `PRIVACY_NOTICE_VERSION` from libs/constants, calls `onNext` on advance, calls `onDecline` on decline/back) — T015 must now pass
- [ ] T078 Write failing unit test for `PATCH /api/consent/withdraw` in apps/backend/src/routes/__tests__/onboarding.consent.withdraw.test.ts (authenticated user with existing consent record → updates `withdrawn_at` timestamp + returns 200; no consent record → 404; unauthenticated → 401; already withdrawn → 409)
- [ ] T079 [US1] Write `PATCH /api/consent/withdraw` handler in apps/backend/src/routes/onboarding.ts (finds user's `consent_records` row by `userId + purpose='onboarding'`, sets `withdrawn_at = now()` via Drizzle, writes `CONSENT_WITHDRAWN` audit log entry) — T078 must now pass; satisfies FR-004 (DPDP Act 2023 withdrawal right); Settings UI consuming this endpoint is deferred to Sprint 4

**Checkpoint**: Consent gate works end-to-end; withdrawal endpoint is available for Settings (Sprint 4); no profile data can be written without a consent record

---

## Phase 4: User Story 2 — User Type Selection (Priority: P1)

**Goal**: Route authenticated consented user into Riser, Lifter, or Dual path; set `user_type` in DB and `path` in Zustand store

**Independent Test**: After consent, user sees exactly 3 choices. Selecting each routes to correct path. No default selection. Selecting and advancing stores path in Zustand.

- [ ] T018 Write failing unit tests for TypeSelectionStep in apps/frontend/src/components/onboarding/steps/__tests__/TypeSelectionStep.test.tsx (3 options render; no default selection; selecting "I want to grow" calls onNext with `{ path: 'riser' }`; selecting "Both" calls onNext with `{ path: 'dual' }`)
- [ ] T019 [US2] Write TypeSelectionStep.tsx in apps/frontend/src/components/onboarding/steps/TypeSelectionStep.tsx (3 radio-style buttons, RHF, each card shows label and description, calls `onNext({ path })` on selection + advance) — T018 must now pass

**Checkpoint**: User type selection works; Zustand store holds selected path

---

## Phase 5: User Story 3 — Riser Onboarding (Priority: P1)

**Goal**: Riser completes 5 data-collection steps (role → goal → skills → learning prefs → summary), profile + learning_preferences saved, redirect to /home

**Independent Test**: Riser path completes all 5 steps. Back button at each step restores prior data. On summary confirm: profiles row upserted, learning_preferences row inserted, onboardingComplete Clerk claim set, redirect to /home.

- [ ] T020 [P] Write failing unit tests for RoleCompanyStep in apps/frontend/src/components/onboarding/steps/__tests__/RoleCompanyStep.test.tsx (2 required text fields; both must be non-empty to advance; blur triggers inline validation; back button calls onBack)
- [ ] T021 [P] Write failing unit tests for CareerGoalStep in apps/frontend/src/components/onboarding/steps/__tests__/CareerGoalStep.test.tsx (target_role required text; target_timeline required select; validation on blur)
- [ ] T022 Write failing unit tests for SkillsStep in apps/frontend/src/components/onboarding/steps/__tests__/SkillsStep.test.tsx (Combobox renders SKILLS_TAXONOMY items; selecting item adds to array; deselecting removes; separate arrays for current_skills and skills_to_develop; both required non-empty to advance)
- [ ] T023 Write failing unit tests for LearningPrefsStep in apps/frontend/src/components/onboarding/steps/__tests__/LearningPrefsStep.test.tsx (3 session_style radio options; frequency select required; neither pre-selected by default)
- [ ] T024 Write failing integration test for POST /api/onboarding/complete (Riser path) in apps/backend/src/routes/__tests__/onboarding.complete.riser.test.ts (happy path: profiles upserted + learning_preferences inserted in same transaction; setOnboardingComplete called; response redirectTo = '/home'; missing consent returns 403; invalid payload returns 400)
- [ ] T025 [P] [US3] Write RoleCompanyStep.tsx in apps/frontend/src/components/onboarding/steps/RoleCompanyStep.tsx (RHF + Zod, current_role + current_company required text fields, blur validation, back button) — T020 must now pass
- [ ] T026 [P] [US3] Write CareerGoalStep.tsx in apps/frontend/src/components/onboarding/steps/CareerGoalStep.tsx (RHF + Zod, target_role text + target_timeline select with timeline options) — T021 must now pass
- [ ] T027 [US3] Write SkillsStep.tsx in apps/frontend/src/components/onboarding/steps/SkillsStep.tsx (Headless UI `<Combobox multiple>` with `@headlessui/tailwindcss` `ui-selected:bg-accent-cyan/20` styling; reads `SKILLS_TAXONOMY` from libs/constants; two separate Combobox instances for current_skills + skills_to_develop) — T022 must now pass
- [ ] T028 [US3] Write LearningPrefsStep.tsx in apps/frontend/src/components/onboarding/steps/LearningPrefsStep.tsx (RHF + Zod, radio group for session_style: structured/conversational/hands-on, frequency select) — T023 must now pass
- [ ] T029 [US3] Write `completeOnboarding()` for Riser path in apps/backend/src/services/onboarding.service.ts (calls `requireConsent(db, userId, 'onboarding')`, opens Drizzle transaction: upserts profiles row with Riser fields, inserts learning_preferences row, calls `adapter.setOnboardingComplete(userId)`) — T024 must now pass
- [ ] T030 [US3] Write SummaryStep.tsx (Riser variant) in apps/frontend/src/components/onboarding/steps/SummaryStep.tsx (read-only summary of all accumulated data; "Confirm" calls `POST /api/onboarding/complete`; on success clears Zustand store + redirects to /home)

**Checkpoint**: Full Riser path works end-to-end; profile + learning_preferences in DB; /home redirect

---

## Phase 6: User Story 4 — Lifter Onboarding (Priority: P1)

**Goal**: Lifter completes 6 data-collection steps (role → expertise → experience/LinkedIn → bio → availability → summary), profile + availability_preferences + verification_status(pending) saved

**Independent Test**: Lifter path completes all 6 steps. Bio < 100 chars shows inline validation. LinkedIn URL without `linkedin.com/in/` rejected. On summary submit: profiles upserted, availability_preferences inserted, verification_status(pending) created, redirect to verification-pending screen.

- [ ] T031 [P] Write failing unit tests for ExpertiseStep in apps/frontend/src/components/onboarding/steps/__tests__/ExpertiseStep.test.tsx (Combobox multiple; min 1 selection required to advance; selected items show with `ui-selected:` styling)
- [ ] T032 [P] Write failing unit tests for ExperienceLinkedInStep in apps/frontend/src/components/onboarding/steps/__tests__/ExperienceLinkedInStep.test.tsx (years_experience must be positive integer; linkedin_url must match `https://linkedin.com/in/*` pattern; both required)
- [ ] T033 Write failing unit tests for BioStep in apps/frontend/src/components/onboarding/steps/__tests__/BioStep.test.tsx (< 100 chars → inline error on blur; > 500 chars → inline error on change; 100-500 chars → quality indicator shows tier: basic/good/strong)
- [ ] T034 Write failing unit tests for AvailabilityStep in apps/frontend/src/components/onboarding/steps/__tests__/AvailabilityStep.test.tsx (at least 1 day required; timezone required; max_sessions_per_week min 1 max 20)
- [ ] T035 Write failing integration test for POST /api/onboarding/complete (Lifter path) in apps/backend/src/routes/__tests__/onboarding.complete.lifter.test.ts (profiles upserted + availability_preferences inserted + verification_status(pending) created in same transaction; response redirectTo = '/onboarding/verification-pending')
- [ ] T036 [P] [US4] Write ExpertiseStep.tsx in apps/frontend/src/components/onboarding/steps/ExpertiseStep.tsx (Headless UI `<Combobox multiple>`, expertise_areas array, `ui-selected:bg-accent-gold/20` styling for Lifter context) — T031 must now pass
- [ ] T037 [P] [US4] Write ExperienceLinkedInStep.tsx in apps/frontend/src/components/onboarding/steps/ExperienceLinkedInStep.tsx (RHF + Zod, years_experience number input, linkedin_url text field with regex `^https://(?:www\.)?linkedin\.com/in/`) — T032 must now pass
- [ ] T038 [US4] Write BioStep.tsx in apps/frontend/src/components/onboarding/steps/BioStep.tsx (controlled textarea, char count display, quality indicator: <100 = error, 100-299 = basic, 300-399 = good, 400-500 = strong, >500 = error) — T033 must now pass
- [ ] T039 [US4] Write AvailabilityStep.tsx in apps/frontend/src/components/onboarding/steps/AvailabilityStep.tsx (days-of-week multi-toggle buttons, IANA timezone Combobox from IANA_TIMEZONES constant, max_sessions_per_week number input) — T034 must now pass
- [ ] T040 [US4] Extend `completeOnboarding()` in apps/backend/src/services/onboarding.service.ts for Lifter path (Drizzle transaction: upserts profiles, inserts availability_preferences, inserts verification_status with status='pending') — T035 must now pass
- [ ] T041 [US4] Extend SummaryStep.tsx for Lifter/Dual variant (shows availability section; "Submit for verification" button calls POST /api/onboarding/complete; on success redirects to /onboarding/verification-pending)

**Checkpoint**: Full Lifter path works end-to-end; availability_preferences + verification_status(pending) in DB

---

## Phase 7: User Story 5 — Dual User Onboarding (Priority: P1)

**Goal**: Dual user completes combined 9-step path; role/company collected once; learning_preferences + verification_status saved; no availability_preferences

**Independent Test**: Dual path shows 9-step progress bar. Role/company step appears once. All Riser steps (3–5) then all Lifter steps (6–8) rendered. On submit: profiles upserted, learning_preferences inserted (no availability_preferences), verification_status(pending) created.

> **Note**: `DualStepDataSchema` type definition and its Zod unit test are already covered by T010/T011 in the Foundational phase. No duplicate schema task is needed here.

- [ ] T042 Write failing integration test for `POST /api/onboarding/complete` (Dual path) in apps/backend/src/routes/__tests__/onboarding.complete.dual.test.ts (profiles upserted + learning_preferences inserted + verification_status(pending) created; NO availability_preferences row written; response `redirectTo = '/onboarding/verification-pending'`)
- [ ] T043 [US5] Extend `completeOnboarding()` in apps/backend/src/services/onboarding.service.ts for Dual path (Drizzle transaction: upserts profiles with combined Riser+Lifter fields, inserts `learning_preferences`, inserts `verification_status(pending)`; explicitly omits `availability_preferences` insert) — T042 must now pass
- [ ] T044 Write failing unit test for Dual path step routing in apps/frontend/src/app/onboarding/__tests__/dual-routing.test.ts (path='dual' → `totalSteps=9`; step 2 renders `RoleCompanyStep`; step 5 renders `LearningPrefsStep`; step 6 renders `ExpertiseStep`; step 9 renders `SummaryStep` with Dual variant)

**Checkpoint**: All three paths (Riser/Lifter/Dual) produce correct DB writes and redirects

---

## Phase 8: User Story 6 — Auth Event Audit Trail (Priority: P1)

**Goal**: All 5 auth event types write immutable audit records with no PII beyond user_id; Svix signature verification blocks unsigned requests

**Independent Test**: Trigger each of the 5 event types. After each, an audit_logs row exists with correct action enum, required fields, no PII beyond user_id. Sending request with invalid Svix signature returns 400. Attempting to UPDATE any audit_logs row is rejected by DB trigger.

- [ ] T047 Write failing unit test for POST /api/webhooks/clerk with valid Svix signature + `session.created` event in apps/backend/src/routes/__tests__/webhooks.clerk.test.ts (audit record written with action=SIGN_IN, user_id from clerk_id lookup, method derived from event data, no email/name in record)
- [ ] T048 [P] Write failing unit tests for `session.ended` (SIGN_OUT), `user.created` (SIGN_UP), `session.token_refreshed` (TOKEN_REFRESH) event handling in apps/backend/src/routes/__tests__/webhooks.clerk.test.ts (each event produces correct action + fields; no PII beyond user_id)
- [ ] T049 [P] Write failing unit test for invalid Svix signature in apps/backend/src/routes/__tests__/webhooks.clerk.test.ts (POST with tampered body → HTTP 400 `{ error: 'invalid_signature' }`)
- [ ] T050 Write failing unit test for AUTH_FAILURE path in apps/backend/src/libs/auth/__tests__/adapter.auth-failure.test.ts (ClerkAuthAdapter.verifyToken() with expired/invalid token → calls logAuthEvent with action=AUTH_FAILURE, ipAddress, reason; no user_id in payload)
- [ ] T051 Write failing schema-level assertion test in apps/backend/src/db/__tests__/audit-no-pii.test.ts (query all audit_logs rows; assert columns email, name, avatar_url, bio, linkedin_url do not exist; assert metadata jsonb field contains no keys matching PII field names)
- [ ] T052 [US6] Write POST /api/webhooks/clerk handler in apps/backend/src/routes/webhooks/clerk.ts (instantiate `svix.Webhook(CLERK_WEBHOOK_SECRET)`, call `wh.verify(rawBody, headers)`, map event.type via `CLERK_EVENT_TO_AUDIT_ACTION`, call `adapter.logAuthEvent()`, return `{ received: true }`) — T047, T048, T049 must now pass
- [ ] T053 [US6] Extend `ClerkAuthAdapter.verifyToken()` in libs/auth/src/adapter.ts to catch token verification errors and call `this.logAuthEvent({ action: 'AUTH_FAILURE', userId: null, ipAddress, reason, timestamp })` — T050 must now pass
- [ ] T054 [US6] Register `/api/webhooks/clerk` route in apps/backend/src/index.ts using `express.raw({ type: 'application/json' })` middleware (raw body required for Svix signature verification) before express.json() global middleware
- [ ] T055 [P] [US6] Verify audit-no-pii test passes against Sprint 2 DB state — T051 must now pass

**Checkpoint**: All 5 auth event types produce compliant audit records; unsigned webhook requests are rejected

---

## Phase 9: User Story 7 — Onboarding State Persistence (Priority: P2)

**Goal**: Zustand store with localStorage persistence; per-user key; skipHydration for SSR safety; full rehydration on browser return

**Independent Test**: Complete steps 1–3, simulate localStorage read after clearing React state. Store rehydrates at step 4 with all step 1–3 data intact. `clearStorage()` removes the localStorage key entirely.

- [ ] T056 Write failing unit tests for Zustand onboarding store in apps/frontend/src/stores/__tests__/onboarding.store.test.ts (`initStore` sets userId; `advanceStep` increments step; `retreatStep` decrements step min 0; `setPath` sets path + updates `totalSteps`; `updateStepData` merges partial data; `clearStorage` removes localStorage key; rehydration from localStorage restores step + path + data)
- [ ] T057 [US7] Write apps/frontend/src/stores/onboarding.store.ts (Zustand `create` with `persist` middleware, `storage: localStorage`, `name: \`onboarding_${userId}\``, `skipHydration: true`, all state fields + actions from contract; `totalSteps` derived: riser=6, lifter=7, dual=9 path steps) — T056 must now pass
- [ ] T058 Write failing persistence integration test in apps/frontend/src/stores/__tests__/onboarding.persistence.test.ts (mock localStorage; complete 3 steps; clear React state; re-create store; assert step=3 and all step 1–3 data fields present)
- [ ] T059 [US7] Export `useHydrateOnboardingStore()` hook from apps/frontend/src/stores/onboarding.store.ts (calls `store.persist.rehydrate()` inside `useEffect`, safe for Next.js SSR) — T058 must now pass

**Checkpoint**: Browser close + reopen mid-onboarding resumes at correct step with all data

---

## Phase 10: User Story 8 — Verification Pending State (Priority: P2)

**Goal**: Lifter/Dual users post-onboarding see the Verification Pending screen, can browse in read-only Riser mode, header shows status badge

**Independent Test**: User with `verificationStatus = 'pending'` navigates to /onboarding/verification-pending. Message "24-48 hours" visible. Status badge visible in header. GET /api/onboarding/status returns `{ onboardingComplete: true, verificationStatus: 'pending' }`.

- [ ] T060 Write failing unit tests for VerificationPendingScreen in apps/frontend/src/components/onboarding/__tests__/VerificationPendingScreen.test.tsx (24-48 hours message renders; status badge renders; "Request session" CTA does not render for pending users)
- [ ] T061 [US8] Write VerificationPendingScreen.tsx in apps/frontend/src/components/onboarding/VerificationPendingScreen.tsx (displays review message, review timeframe, status badge, link to browse platform in read-only mode) — T060 must now pass
- [ ] T062 Write failing integration test for GET /api/onboarding/status in apps/backend/src/routes/__tests__/onboarding.status.test.ts (onboardingComplete=false for new user; onboardingComplete=true + verificationStatus='pending' for Lifter post-onboarding; onboardingComplete=true + no verificationStatus for Riser)
- [ ] T063 [US8] Write GET /api/onboarding/status route in apps/backend/src/routes/onboarding.ts (queries users table by clerk_id, joins verification_status if exists, returns OnboardingStatusResponse) — T062 must now pass
- [ ] T064 [P] [US8] Write apps/frontend/src/app/onboarding/verification-pending/page.tsx (renders VerificationPendingScreen, requires auth, redirects to /home if user is already verified)
- [ ] T080 Write failing unit test for AppShell header status badge in apps/frontend/src/components/layout/__tests__/AppShell.verification-badge.test.tsx (user with verificationStatus='pending' → Badge renders in header with "Verification Pending" label; user with verificationStatus='approved' → no badge; Riser user with no verificationStatus → no badge)
- [ ] T081 [US8] Extend AppShell.tsx in apps/frontend/src/components/layout/AppShell.tsx to conditionally render a `<Badge>` in the header when `verificationStatus === 'pending'` (reads status from React Query `useOnboardingStatus()` hook that calls `GET /api/onboarding/status`; styled with `bg-accent-gold/20 text-accent-gold` token; hidden for Riser users and approved Lifters) — T080 must now pass; satisfies FR-021

**Checkpoint**: Verification Pending state renders correctly; status badge visible in header for all pending Lifter/Dual users; GET /api/onboarding/status returns correct state

---

## Phase 11: Onboarding Gate + Layout + Step Router (Cross-Cutting)

**Purpose**: Wire all step components into the onboarding layout, implement Next.js middleware gate, and connect Zustand store to routing

- [ ] T065 Write failing middleware integration test in apps/frontend/src/__tests__/middleware.test.ts (authenticated user with no onboardingComplete claim → redirect to /onboarding; authenticated user with onboardingComplete=true → request passes through; unauthenticated → redirect to /sign-in; /api/* paths → always pass through)
- [ ] T066 Write apps/frontend/src/middleware.ts (Next.js Edge Runtime; imports `authMiddleware` from `@clerk/nextjs/server`; reads `onboardingComplete` from session claims; `matcher` excludes `/sign-in`, `/sign-up`, `/onboarding(.*)`, `/api(.*)`, `/_next(.*)`, `/favicon.ico`) — T065 must now pass
- [ ] T067 [P] Write ProgressBar.tsx in apps/frontend/src/components/onboarding/ProgressBar.tsx (renders "Step {step} of {totalSteps}" using props; progress fill bar using Tailwind width token; hidden on step 0 / consent screen)
- [ ] T068 [P] Write StepTransition.tsx in apps/frontend/src/components/onboarding/StepTransition.tsx (wraps children in `<div>` with Tailwind `transition-all duration-300`; direction=1 → initial class `translate-x-full opacity-0` → active `translate-x-0 opacity-100`; direction=-1 → initial `-translate-x-full opacity-0`)
- [ ] T069 Write apps/frontend/src/app/onboarding/layout.tsx (full-screen layout, no AppShell; renders `<ProgressBar>` at top; wraps `{children}` in `<StepTransition direction={direction}>` where direction comes from Zustand store comparison)
- [ ] T070 Write apps/frontend/src/app/onboarding/page.tsx (renders ConsentStep; calls `useHydrateOnboardingStore()` on mount with authenticated userId; on consent given calls `POST /api/onboarding/consent` then advances store to step 1)
- [ ] T071 Write apps/frontend/src/app/onboarding/[step]/page.tsx (reads `step` and `path` from Zustand store; renders correct step component for each step index per path; handles `onNext` by calling `store.updateStepData()` + `store.advanceStep()`; handles `onBack` by calling `store.retreatStep()`)
- [ ] T072 Write failing end-to-end integration test for full Riser flow in apps/frontend/src/__tests__/riser-flow.integration.test.tsx (simulate consent → type=riser → role/company → goal → skills → learning prefs → summary confirm; assert localStorage cleared + POST /api/onboarding/complete called with correct payload + redirect to /home)

---

## Phase 12: Polish & Cross-Cutting Concerns

- [ ] T073 [P] Add `PRIVACY_NOTICE_VERSION = '1.0.0'` to libs/constants/src/index.ts (used by ConsentStep and POST /api/onboarding/consent validation)
- [ ] T074 [P] Add `IANA_TIMEZONES` constant (array of IANA timezone strings including Asia/Kolkata etc.) to libs/constants/src/index.ts (used by AvailabilityStep)
- [ ] T075 Run ESLint lint check to confirm zero direct Clerk SDK imports outside libs/auth (`no-restricted-imports` rule from Sprint 1 CI)
- [ ] T076 Run full test suite; confirm ≥80% backend line coverage + ≥70% frontend non-UI logic coverage; fix any coverage gaps
- [ ] T077 [P] Run `.specify/scripts/bash/update-agent-context.sh claude` to update CLAUDE.md with Sprint 2 new dependencies (react-hook-form, @headlessui/react, svix)
- [ ] T082 Add Lighthouse CI step to `.github/workflows/frontend.yml` asserting LCP < 2500ms and performance score ≥ 95 on `/onboarding/verification-pending` route using `@lhci/cli` against the staging URL (satisfies SC-005 + Constitution §IV)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS all user stories
- **US1 (Phase 3)**: Depends on Foundational — consent gate is prerequisite for all paths
- **US2 (Phase 4)**: Depends on US1 — type selection follows consent
- **US3, US4 (Phases 5–6)**: Depend on US2 — can proceed in parallel once type selection works
- **US5 (Phase 7)**: Depends on US3 + US4 — Dual reuses all their step components
- **US6 (Phase 8)**: Depends on Foundational only — auth audit is independent of path steps
- **US7 (Phase 9)**: Depends on Foundational (store depends on types) — can be built alongside US1
- **US8 (Phase 10)**: Depends on US4/US5 (verification record must be created first)
- **Gate + Layout (Phase 11)**: Depends on all step components existing — wires everything together
- **Polish (Phase 12)**: Depends on all phases

### User Story Dependencies

```
Foundational (T003–T013)
    │
    ├──► US6 (T047–T055) — independent; auth audit parallel to path work
    │
    ├──► US7 (T056–T059) — store; parallel to path work
    │
    └──► US1 (T014–T017, T078–T079)
              │
              └──► US2 (T018–T019)
                        │
                        ├──► US3 (T020–T030) ─┐
                        │                      ├──► US5 (T042–T044)
                        └──► US4 (T031–T041) ─┘
                                  │
                                  └──► US8 (T060–T064)
                                            │
                                            └──► Gate + Layout (T065–T072)
```

### Within Each User Story

- Tests MUST be written and **fail** before implementation (Red-Green-Refactor)
- Schema before service before endpoint before component
- Core implementation before integration with other stories

---

## Parallel Opportunities

```bash
# Phase 2 — run in parallel after T001/T002:
T004 (learning_preferences schema) ‖ T005 (availability_preferences schema) ‖ T006 (profiles columns)

# Phase 5 + Phase 8 — can run in parallel:
US3 Riser steps (T020–T030) ‖ US6 Auth audit (T047–T055) ‖ US7 Store (T056–T059)

# Phase 5 + Phase 6 — step component tests can run in parallel:
T020 (RoleCompany test) ‖ T021 (CareerGoal test) ‖ T031 (Expertise test) ‖ T032 (ExperienceLinkedIn test)

# Phase 11 — ProgressBar + StepTransition are independent:
T067 (ProgressBar) ‖ T068 (StepTransition)
```

---

## Implementation Strategy

### MVP First (US1 + US2 + US3 — Riser path only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: US1 (Consent Gate)
4. Complete Phase 4: US2 (Type Selection)
5. Complete Phase 5: US3 (Riser Onboarding)
6. **STOP and VALIDATE**: Full Riser path end-to-end
7. Riser users can now onboard — this is the MVP

### Incremental Delivery

1. Foundation → Riser path (MVP) → Lifter path → Dual path
2. Auth audit trail (US6) and State persistence (US7) built in parallel during path work
3. Verification Pending (US8) and Gate + Layout added last (depend on everything else)

---

## Notes

- TDD is non-negotiable (Constitution §XIV): every test task listed above MUST fail before its implementation task begins
- `PRIVACY_NOTICE_VERSION` ('1.0.0') MUST come from libs/constants — never hardcoded in component or route
- Svix webhook: use `express.raw()` (not `express.json()`) on the `/api/webhooks/*` path; Svix requires the raw request body for signature verification
- Zustand `skipHydration: true` is required — without it, Next.js SSR produces hydration mismatch errors
- AvailabilityStep and availability_preferences are Lifter-path ONLY — Dual path explicitly omits them (FR-015)
- All step components receive data via `onNext` callback, not via direct store writes — the parent layout commits to store on step advance
