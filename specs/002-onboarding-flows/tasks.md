# Tasks: Onboarding Flows

**Feature**: 002-onboarding-flows | **Generated**: 2026-04-20 (amended 2026-04-23 — v2 reconciliation pass)
**Plan**: [plan.md](./plan.md) | **Spec**: [spec.md](./spec.md)
**Branch**: `spec-kit/v2`

> **Alignment note (2026-04-20)**: This file replaces the pre-alignment version. Key changes:
> - `service_offerings` table added (multi-offering builder, multiple rows per Lifter)
> - `skills_to_develop` removed from all onboarding tasks — AI-generated, Sprint 6 only
> - Both path is now sequential (riser → lifter), not a merged 9-step path
> - `onboardingPathEnum` = `riser | lifter | both_riser_phase | both_lifter_phase`
> - `AccomplishmentsStep` and `ServiceOfferingsStep` added for Lifter flow
> - New `profiles` columns: `career_ambition`, `professional_function`, `resume_parsed`, `key_achievements`, `certifications`
> - `DualStepDataSchema` removed; replaced by independent `RiserStepDataSchema` + `LifterStepDataSchema`

---

## Summary

- **Total tasks**: 113 (T001–T111, plus T031a and T031b)
- **User stories**: US1–US8 (all 8); US5 extended with Scenario 6 (v2 #32, added 2026-04-23)
- **Phases**: 12 (1 setup, 1 foundational, 8 user-story/conversion, 1 polish, 1 coverage gaps)
- **Parallel tasks**: 32 marked [P]
- **TDD**: Test tasks precede implementation tasks in every phase (Constitution XIV — non-negotiable)
- **MVP scope**: Phase 1 + Phase 2 + Phase 3 (consent gate with DB + types baseline)

---

## Phase 1: Setup

**Goal**: Install new dependencies. Scaffold known-empty files so downstream tasks have stable paths.

- [ ] T001 Install frontend packages: add `react-hook-form@7`, `@hookform/resolvers`, `@headlessui/react`, `@headlessui/tailwindcss` to apps/frontend/package.json and run `npm install` from repo root
- [ ] T002 Install backend package: add `svix` to apps/backend/package.json and run `npm install` from repo root
- [ ] T003 Create apps/backend/src/db/schema/service-offerings.ts as an empty TypeScript file (placeholder — filled in Phase 2)
- [ ] T004 [P] Create directory apps/backend/src/routes/webhooks/ and empty file clerk.ts
- [ ] T005 [P] Create directory apps/frontend/src/components/onboarding/steps/ and empty barrel file index.ts

---

## Phase 2: Foundational

**Goal**: DB schema, shared types, auth adapter, and Zustand store — all are blocking prerequisites. Complete every task in this phase before any user story phase starts.

**Independent test**: Migration 0003 runs on a clean Sprint 1 DB; `service_offerings` table accepts 2 rows with same `lifter_id`; all Zod schemas parse valid payloads and reject invalid ones; Zustand store unit tests pass.

### 2A — DB Schema (T006–T014)

- [ ] T006 [P] Add `sessionStyleEnum`, `frequencyPreferenceEnum`, `learningPreferences` table (user_id PK FK → users, session_style, frequency_preference, created_at, updated_at) to apps/backend/src/db/schema/onboarding.ts
- [ ] T007 [P] Add `dayOfWeekEnum`, `availabilityPreferences` table (user_id PK FK → users, days_of_week JSONB, timezone TEXT, max_sessions_per_week INTEGER, created_at, updated_at) to apps/backend/src/db/schema/onboarding.ts
- [ ] T008 [P] Implement apps/backend/src/db/schema/service-offerings.ts — `serviceOfferingCategoryEnum` (career_coaching, interview_prep, skill_building, resume_review, mock_interview — exactly 5 values per FR-014), `deliveryFormatEnum` (video_call, async_feedback, chat), `serviceOfferings` table (id UUID PK, lifter_id FK → users with onDelete cascade, title TEXT NOT NULL, category, duration_minutes INTEGER, price_inr INTEGER, description TEXT, delivery_format, is_active BOOLEAN DEFAULT true, created_at TIMESTAMPTZ); composite index on (lifter_id, is_active)
- [ ] T009 [P] Add Sprint 2 columns to `profiles` in apps/backend/src/db/schema/profiles.ts: `target_role TEXT`, `target_timeline TEXT`, `career_ambition TEXT`, `industry VARCHAR(100)`, `professional_function VARCHAR(100)`, `resume_parsed BOOLEAN DEFAULT false`, `expertise_areas JSONB DEFAULT '[]'`, `key_achievements TEXT`, `certifications JSONB DEFAULT '[]'`; do NOT add `skills_to_develop` — it is AI-populated by Sprint 6 trajectory engine only. Also add `onboarding_phase VARCHAR(30) DEFAULT NULL` to `users` table in apps/backend/src/db/schema/users.ts (nullable; values: `both_riser_phase` | `both_lifter_phase` | NULL — required by FR-015, FR-022, and US5/US6 Both-flow logic)
- [ ] T010 Extend `auditActionEnum` in apps/backend/src/db/schema/audit.ts: append `sign_in`, `sign_out`, `sign_up`, `token_refresh`, `auth_failure` (lowercase snake_case — matches spec 007 convention; both specs extend the same Postgres enum)
- [ ] T011 Re-export service-offerings schema from apps/backend/src/db/schema/index.ts
- [ ] T012 Run `npx drizzle-kit generate` from apps/backend/ to produce migration `0003_onboarding_schema.sql`
- [ ] T013 Write migration integration test in apps/backend/src/db/__tests__/migration-0003.test.ts — migration runs on clean Sprint 1 DB (testcontainers); `learning_preferences`, `availability_preferences`, `service_offerings` tables exist; `service_offerings` accepts 2 rows with same `lifter_id`; new `profiles` columns are nullable; `audit_action` enum includes all 5 auth types as lowercase (`sign_in`, `sign_out`, `sign_up`, `token_refresh`, `auth_failure`); `users.onboarding_phase` column exists and is nullable; `skills_to_develop` column does NOT exist on `profiles`
- [ ] T014 Run T013 — MUST FAIL before migration applied; PASS after `0003_onboarding_schema.sql` runs

### 2B — Shared Types (T015–T019)

- [ ] T015 [P] Add `LearningPreferencesSchema`, `AvailabilityPreferencesSchema`, `DayOfWeek` type alias, `ServiceOfferingInputSchema`, `ServiceOfferingsPayloadSchema` (z.array min 1) to libs/types/src/index.ts
- [ ] T016 [P] Add `onboardingPathEnum` (z.enum(['riser','lifter','both_riser_phase','both_lifter_phase'])), `RiserStepDataSchema` (resume_url?, career_ambition?, industry?, professional_function?, current_skills?, target_role?, target_timeline?, session_style?, frequency?; NO skills_to_develop), `LifterStepDataSchema` (current_role?, current_company?, years_experience?, key_achievements?, accomplishment_tags?, certifications?, expertise_areas?, service_offerings?, days_of_week?, timezone?, max_sessions_per_week?, bio?, linkedin_url?), `OnboardingStateSchema` (userId, step, path, consentGiven, riserData?, lifterData?; NO DualStepDataSchema) to libs/types/src/index.ts
- [ ] T017 [P] Add `ClerkWebhookEventSchema` (5 event types), `OnboardingCompleteRequestSchema`, `OnboardingStatusResponseSchema` (includes `onboarding_phase` field for Both users) to libs/types/src/index.ts
- [ ] T018 Write unit tests in libs/types/src/__tests__/onboarding-types.test.ts — valid payloads parse; `ServiceOfferingInputSchema` rejects empty title; `RiserStepDataSchema` does NOT have `skills_to_develop` key (Zod `strip` test); `ServiceOfferingsPayloadSchema` rejects empty array; all 4 `onboardingPathEnum` values parse; `OnboardingStateSchema` with `DualStepDataSchema` key fails (backward-compat check)
- [ ] T019 Run T018 tests — MUST FAIL before T015–T017 complete; PASS after

### 2C — Auth Adapter (T020–T022)

- [ ] T020 [P] Add `setOnboardingComplete(userId: string): Promise<void>` and `logAuthEvent(event: AuthEventPayload): Promise<void>` to `AuthAdapter` interface in libs/auth/src/adapter.ts
- [ ] T021 [P] Implement both methods in libs/auth/src/clerk-adapter.ts: `setOnboardingComplete` calls Clerk Backend SDK `updateUserMetadata({ publicMetadata: { onboardingComplete: true } })`; `logAuthEvent` does Drizzle insert to `audit_logs` using new `auditActionEnum` values; no PII fields beyond `user_id`
- [ ] T022 Write unit tests in libs/auth/src/__tests__/auth-adapter.test.ts — `setOnboardingComplete` sets correct Clerk claim; `logAuthEvent('sign_in')` writes correct record; `logAuthEvent('auth_failure')` writes record with null `user_id` and IP address; no email/name/bio in any emitted record

### 2D — Zustand Store (T023–T024)

- [ ] T023 Write unit tests for onboarding store in apps/frontend/src/stores/__tests__/onboarding.store.test.ts — `advanceStep` increments step; `retreatStep` decrements min 0; `setPath('riser')` sets path; `updateRiserData` deep-merges riserData; `updateLifterData` merges lifterData; `clearStorage` removes `onboarding_${userId}` key from localStorage; calling `transitionToBothLifterPhase()` sets path to `'both_lifter_phase'` and copies `riserData.current_role` into `lifterData.current_role`
- [ ] T024 Implement apps/frontend/src/stores/onboarding.store.ts — Zustand `create` + `persist` middleware (storage: localStorage, name: `` `onboarding_${userId}` ``, `skipHydration: true`); state: `userId`, `step`, `path` (onboardingPathEnum), `consentGiven`, `riserData` (Partial<RiserStepData>), `lifterData` (Partial<LifterStepData>); actions: `advanceStep`, `retreatStep`, `setPath`, `updateRiserData`, `updateLifterData`, `transitionToBothLifterPhase`, `clearStorage`; export `useHydrateOnboardingStore()` hook (calls `store.persist.rehydrate()` inside `useEffect`) — T023 must now pass

---

## Phase 3: User Story 1 — Consent Gate

**Story goal**: No personal data written without explicit opt-in. Consent record precedes any profile write. Withdrawal available via Settings endpoint (deferred UI).

**Independent test**: `POST /api/onboarding/consent` without prior record creates consent row; with prior record returns 409; `POST /api/onboarding/complete` without consent returns 403. `ConsentStep` renders with unchecked checkbox; "Continue" disabled until checked.

- [ ] T025 [US1] Write integration test in apps/backend/src/__tests__/onboarding/consent-gate.test.ts — `POST /api/onboarding/complete` returns 403 when no `consent_records` row exists; profile write attempt inside `onboarding.service.ts` without consent record is rejected by `requireConsent()` guard
- [ ] T026 [US1] Implement `requireConsent(userId, db)` guard in apps/backend/src/services/onboarding.service.ts — queries `consent_records` table; throws HTTP 403 error if no record found; called at the start of every `complete*` and `completeBothRiserPhase*` service method
- [ ] T027 [US1] [P] Implement stubs `POST /api/onboarding/consent`, `POST /api/onboarding/complete`, `GET /api/onboarding/status` in apps/backend/src/routes/onboarding.ts — consent POST writes `consent_records` row; complete POST calls `requireConsent()` first (returns 403 if none); status GET returns `{ onboarding_phase }` for Both users
- [ ] T028 [US1] Write integration test — `POST /api/onboarding/consent` creates record with `purpose: 'onboarding'`, `version: '1.0.0'`, `user_id`, and timestamp; consent record present before any `profiles` row is written in apps/backend/src/__tests__/onboarding/consent-record.test.ts
- [ ] T029 [US1] [P] Write component test for `ConsentStep` in apps/frontend/src/components/onboarding/steps/__tests__/ConsentStep.test.tsx — checkbox unchecked by default; "Continue" button disabled until checked; on check + submit calls `onComplete`; renders privacy notice text containing version `PRIVACY_NOTICE_VERSION`
- [ ] T030 [US1] [P] Implement ConsentStep.tsx in apps/frontend/src/components/onboarding/steps/ConsentStep.tsx — RHF + Zod; opt-in checkbox unchecked by default (FR-002); "Continue" disabled until `checked === true`; on submit: calls `POST /api/onboarding/consent`, stores `consentGiven: true` in Zustand, calls `onComplete` — T029 must now pass
- [ ] T031 [US1] [P] Add `PRIVACY_NOTICE_VERSION = '1.0.0'` to libs/constants/src/index.ts
- [ ] T031a [US1] [P] Write component test for `StepTransition` in apps/frontend/src/components/onboarding/__tests__/StepTransition.test.tsx — with `direction=1`: child renders with forward-transition class; with `direction=-1`: backward-transition class; snapshot for both directions — MUST FAIL until T032 is implemented
- [ ] T031b [US1] [P] Write component test for `ProgressBar` in apps/frontend/src/components/onboarding/__tests__/ProgressBar.test.tsx — at step 0: component hidden; at step 1 of Riser path: renders "Step 1 of 6"; at step 1 of Lifter path: renders "Step 1 of 9"; snapshot test — MUST FAIL until T033 is implemented
- [ ] T032 [US1] [P] Implement StepTransition.tsx in apps/frontend/src/components/onboarding/StepTransition.tsx — `direction` prop (1=forward, -1=backward); wraps children in `<div>` with CSS `opacity 0→1 + translateX ±8→0` Tailwind transition classes (no Framer Motion) — T031a must now pass
- [ ] T033 [US1] [P] Implement ProgressBar.tsx in apps/frontend/src/components/onboarding/ProgressBar.tsx — reads `step` and `path` from Zustand store; total steps per path (Riser: 6, Lifter: 9, both phases: per-phase 6 or 9); renders "Step X of Y" + filled progress bar; hidden on step 0 (consent) — T031b must now pass
- [ ] T034 [US1] Integration test — `PATCH /api/consent/withdraw` (authenticated, existing record) updates `withdrawn_at` timestamp and writes `CONSENT_WITHDRAWN` audit log; unauthenticated returns 401; no record returns 404 (endpoint satisfies FR-004; Settings UI consuming this is Sprint 4)
- [ ] T035 [US1] Implement `PATCH /api/consent/withdraw` in apps/backend/src/routes/onboarding.ts — finds consent record by `userId + purpose='onboarding'`; sets `withdrawn_at = now()`; writes `CONSENT_WITHDRAWN` audit entry via `adapter.logAuthEvent()` — T034 must now pass

---

## Phase 4: User Story 6 — Auth Event Audit Trail

**Story goal**: All 5 auth event types produce immutable audit records with no PII beyond `user_id`. Svix signature verification blocks unsigned requests.

**Independent test**: Each event type produces a correct audit record. Invalid Svix signature → 400. `audit_logs` UPDATE rejected by Sprint 1 append-only trigger.

- [X] T036 [US6] Write unit test in apps/backend/src/__tests__/webhooks/clerk-webhook.test.ts — `POST /api/webhooks/clerk` with invalid Svix signature returns 400 `{ error: 'invalid_signature' }`
- [X] T037 [US6] [P] Write unit tests — `session.created` (`sign_in`), `session.ended` (`sign_out`), `user.created` (`sign_up`), `session.token_refreshed` (`token_refresh`) Clerk events each produce correct `audit_logs` record with no PII fields
- [X] T038 [US6] [P] Write unit test — `auth_failure` (adapter-side) produces `audit_logs` record with `ip_address` + `failure_reason`; `user_id` is null/absent
- [X] T039 [US6] Implement apps/backend/src/routes/webhooks/clerk.ts — instantiate `svix.Webhook(CLERK_WEBHOOK_SECRET)`; `wh.verify(rawBody, headers)` throws on invalid sig; map `event.type` to `auditActionEnum` via lookup table; call `adapter.logAuthEvent()` for 4 deliverable types; return `{ received: true }` — T036, T037 must now pass
- [X] T040 [US6] Register `/api/webhooks/clerk` route in apps/backend/src/index.ts using `express.raw({ type: 'application/json' })` middleware (raw body required for Svix verification; must be registered before global `express.json()`)
- [X] T041 [US6] Extend `ClerkAuthAdapter` in libs/auth/src/clerk-adapter.ts to catch token verification errors and call `this.logAuthEvent({ action: 'auth_failure', userId: null, ipAddress, reason, timestamp })` — T038 must now pass
- [X] T042 [US6] [P] Write schema-level PII assertion test in apps/backend/src/__tests__/audit/pii-check.test.ts — query all `audit_logs` rows after running all 5 event types; assert columns `email`, `name`, `bio`, `linkedin_url`, `avatar_url` do not exist and `metadata` JSONB contains no PII keys
- [X] T043 [US6] Write append-only assertion test — direct `UPDATE audit_logs SET action='ADMIN_ACTION' WHERE id=...` is rejected by the Sprint 1 DB trigger (new `auditActionEnum` values do not break the trigger)

---

## Phase 5: User Story 2 — User Type Selection

**Story goal**: Exactly 3 choices; selection sets `path` in Zustand store to correct value.

**Independent test**: `TypeSelectionStep` renders 3 options; "Both" maps to `both_riser_phase`; no default selection; Continue disabled until a choice is made.

- [X] T044 [US2] [P] Write component test in apps/frontend/src/components/onboarding/steps/__tests__/TypeSelectionStep.test.tsx — 3 options render with correct labels; no default selected; selecting "I want to grow" calls `onComplete({ path: 'riser' })`; selecting "Both" calls `onComplete({ path: 'both_riser_phase' })`; Continue disabled until selection
- [X] T045 [US2] Implement TypeSelectionStep.tsx in apps/frontend/src/components/onboarding/steps/TypeSelectionStep.tsx — 3 radio-style card buttons (I want to grow / I want to give back / Both); RHF controlled; Continue disabled until selection; on submit: `store.setPath(path)` — T044 must now pass
- [X] T046 [US2] Backend — ensure `POST /api/onboarding/complete` accepts and writes `user_type` field to `users.user_type` (called once at first completion); covered by existing route stub from T027

---

## Phase 6: User Story 3 — Riser Onboarding

**Story goal**: 5 screens (role+resume → goal+ambition → skills+industry → prefs → summary). Profile saved with `career_ambition`, `industry`, `professional_function`, `resume_parsed`. `skills_to_develop` NOT written. Redirect to `/rise/loading`.

**Independent test**: `completeRiserOnboarding()` profile row contains new Sprint 2 columns; no `skills_to_develop` column set; `SkillsIndustryStep` has no skills_to_develop field; resume upload auto-fills on success.

- [X] T047 [US3] Integration test — `POST /api/onboarding/parse-resume` with a valid PDF fixture returns `{ role, company, skills: string[] }` in apps/backend/src/__tests__/onboarding/resume-parse.test.ts
- [X] T048 [US3] Integration test — `completeRiserOnboarding(db, userId, data)` writes `profiles` row with `career_ambition`, `industry`, `professional_function`, `resume_parsed`; writes `learning_preferences` row; `profiles.skills_to_develop` is NOT set (column does not exist per migration test); calls `setOnboardingComplete(userId)` for standalone Riser in apps/backend/src/__tests__/onboarding/riser-complete.test.ts
- [X] T049 [US3] Integration test — `POST /api/onboarding/complete` for Riser path responds with `{ redirectTo: '/rise/loading' }`; `onboardingComplete` Clerk claim is set
- [X] T050 [US3] [P] Component test — `RoleCompanyStep` renders resume upload zone (drag-and-drop + file picker, `.pdf .docx`); on mock-success response: role, company, skills fields auto-fill with "From Resume" badge; on mock-error: `react-hot-toast` fires, fields remain editable in apps/frontend/src/components/onboarding/steps/__tests__/RoleCompanyStep.test.tsx
- [X] T051 [US3] [P] Component test — `SkillsIndustryStep` does NOT contain any element with `skills_to_develop` text or test-id; does render `industry` dropdown and `professional_function` dropdown
- [X] T052 [US3] [P] Component test — `CareerGoalStep` renders optional `career_ambition` textarea; target_role chips; target_timeline select; career_ambition is optional (step can advance without it)
- [X] T053 [US3] Implement `POST /api/onboarding/parse-resume` in apps/backend/src/routes/onboarding.ts — `multipart/form-data`; accepts PDF/DOCX; returns `{ role, company, skills }`; on parse failure returns `{ error: 'parse_failed' }` (stub parser returning mock data is acceptable for Sprint 2) — T047 must now pass
- [X] T054 [US3] Implement `completeRiserOnboarding(db, userId, data)` in apps/backend/src/services/onboarding.service.ts — `requireConsent()` guard; Drizzle transaction: upsert `profiles` (target_role, target_timeline, career_ambition, industry, professional_function, resume_parsed, current_role, current_company, current_skills); insert `learning_preferences`; do NOT set `skills_to_develop`; call `adapter.setOnboardingComplete(userId)` for standalone Riser — T048 must now pass
- [X] T055 [US3] Wire `completeRiserOnboarding` into `POST /api/onboarding/complete` route for `path: 'riser'` branch in apps/backend/src/routes/onboarding.ts — T049 must now pass
- [X] T056 [US3] Implement RoleCompanyStep.tsx in apps/frontend/src/components/onboarding/steps/RoleCompanyStep.tsx — RHF + Zod; `current_role` + `current_company` text inputs (required); `years_experience` number input; drag-and-drop resume upload zone (accepts `.pdf .docx`); on file drop/select: `POST /api/onboarding/parse-resume`; on success: set field values + "From Resume" badge on auto-filled fields; on failure: toast — T050 must now pass
- [X] T057 [US3] Implement CareerGoalStep.tsx in apps/frontend/src/components/onboarding/steps/CareerGoalStep.tsx — RHF + Zod; `target_role` tag chip multi-select from `SKILLS_TAXONOMY` + free-text fallback; optional `career_ambition` textarea (placeholder: "e.g. Lead a product team at a Series B startup", max 500 chars); `target_timeline` select; on advance: `store.updateRiserData({ target_role, career_ambition, target_timeline })` — T052 must now pass
- [X] T058 [US3] Implement SkillsIndustryStep.tsx in apps/frontend/src/components/onboarding/steps/SkillsIndustryStep.tsx — RHF + Zod; `current_skills` multi-select tag grid from `libs/constants/skills.ts`; `industry` select from curated 20-item list constant; `professional_function` select from curated list; NO `skills_to_develop` field anywhere in this component; on advance: `store.updateRiserData({ current_skills, industry, professional_function })` — T051 must now pass
- [X] T059 [US3] Implement LearningPrefsStep.tsx in apps/frontend/src/components/onboarding/steps/LearningPrefsStep.tsx — RHF + Zod; radio group for `session_style` (structured/conversational/hands-on); `frequency` select; on advance: `store.updateRiserData({ session_style, frequency })`
- [X] T060 [US3] Implement SummaryStep.tsx (Riser variant) in apps/frontend/src/components/onboarding/steps/SummaryStep.tsx — reads full `riserData` from Zustand store; renders read-only summary of all fields; "Confirm" button: `POST /api/onboarding/complete` with `{ path: 'riser', ...riserData }`; on success: `store.clearStorage()`; navigate to `/rise/loading`; for `both_riser_phase`: calls `completeBothRiserPhase` endpoint instead and calls `store.transitionToBothLifterPhase()` then navigates to Lifter step 1
- [X] T061 [US3] Component test — `SummaryStep` (Riser, `path='riser'`): confirm submits, clears store, navigates to `/rise/loading`; back button enabled

---

## Phase 7: User Story 4 — Lifter Onboarding

**Story goal**: 8 screens (background → accomplishments → expertise → service offerings → availability → experience/LinkedIn → bio → summary). Multiple `service_offerings` rows inserted. Verification record created. Redirect to verification-pending.

**Independent test**: `completeLifterOnboarding()` inserts 2 `service_offerings` rows for same `lifter_id`; creates `verification_status` with `pending`; `ServiceOfferingsStep` blocks Next if no offerings added; `ExpertiseStep` blocks more than 5 selections.

- [X] T062 [US4] Integration test — `completeLifterOnboarding(db, userId, data)` with 2 offerings in `data.service_offerings`: 2 `service_offerings` rows exist for `lifter_id`; `availability_preferences` row exists; `profiles.key_achievements` and `profiles.certifications` updated; `verification_status` row with `status: 'pending'` created; `setOnboardingComplete` called in apps/backend/src/__tests__/onboarding/lifter-complete.test.ts
- [X] T063 [US4] Integration test — `POST /api/onboarding/complete` for Lifter path with `service_offerings: []` returns 400 with validation error
- [X] T064 [US4] [P] Component test — `AccomplishmentsStep` renders: `key_achievements` textarea (maxLength indicator); `accomplishment_tags` chip multi-select with custom input; `certifications` chip list with custom text input in apps/frontend/src/components/onboarding/steps/__tests__/AccomplishmentsStep.test.tsx
- [X] T065 [US4] [P] Component test — `ServiceOfferingsStep`: "Next" disabled when offerings list is empty; after adding one valid offering "Next" enables; offering appears in rendered list; clicking remove removes it
- [X] T066 [US4] [P] Component test — `ExpertiseStep`: selecting 5 expertise chips disables further selection; counter shows "5/5 selected"; attempting 6th chip click has no effect
- [X] T067 [US4] [P] Component test — `BioStep`: "Next" disabled when bio < 100 chars; char count badge updates on input; quality indicator text changes at 100/200/350 char thresholds
- [X] T068 [US4] [P] Component test — `ExperienceLinkedInStep`: rejects `https://twitter.com/x` with inline error; accepts `https://linkedin.com/in/username`; `years_experience` rejects negative values
- [X] T069 [US4] Implement `completeLifterOnboarding(db, userId, data)` in apps/backend/src/services/onboarding.service.ts — `requireConsent()` guard; Drizzle transaction: upsert `profiles` (key_achievements, certifications, expertise_areas, bio, linkedin_url, years_experience, current_role, current_company); insert `availability_preferences`; bulk INSERT `service_offerings` (one row per item in `data.service_offerings`, all with same `lifter_id`); insert `verification_status` with `status: 'pending'`; call `adapter.setOnboardingComplete(userId)` — T062, T063 must now pass
- [X] T070 [US4] Wire `completeLifterOnboarding` into `POST /api/onboarding/complete` for `path: 'lifter'` branch in apps/backend/src/routes/onboarding.ts
- [X] T071 [US4] Implement AccomplishmentsStep.tsx in apps/frontend/src/components/onboarding/steps/AccomplishmentsStep.tsx — RHF + Zod; `key_achievements` textarea (max 1000 chars, char counter); `accomplishment_tags` pre-prompted chip multi-select + "Add custom" text input; `certifications` pre-filled chips + custom text input; on advance: `store.updateLifterData({ key_achievements, accomplishment_tags, certifications })` — T064 must now pass
- [X] T072 [US4] Implement ExpertiseStep.tsx in apps/frontend/src/components/onboarding/steps/ExpertiseStep.tsx — Headless UI `Combobox multiple={true}`; `expertise_areas` hard cap at 5 (selection disabled when 5 reached, counter shows N/5); `industries` multi-select (same taxonomy constant as Riser); advisory functions select; RHF + Zod — T066 must now pass
- [X] T073 [US4] Implement ServiceOfferingsStep.tsx in apps/frontend/src/components/onboarding/steps/ServiceOfferingsStep.tsx — inline offering builder: `title` required text (max 120); `category` chip grid (5 categories: career_coaching, interview_prep, skill_building, resume_review, mock_interview — matches FR-014 and T008 enum exactly); `duration_minutes` select (15/30/45/60/90); `price_inr` number (0–10000); `description` textarea (max 500); `delivery_format` chips (video_call/async_feedback/chat); "Add Offering" button adds to list; rendered list with remove buttons; reorder via up/down; "Next" disabled until list has ≥1 item; on advance: `store.updateLifterData({ service_offerings })` — T065 must now pass
- [X] T074 [US4] Implement AvailabilityStep.tsx in apps/frontend/src/components/onboarding/steps/AvailabilityStep.tsx — days-of-week toggle buttons (Mon–Sun, multi-select); IANA timezone combobox with search (default: `Asia/Kolkata`); `max_sessions_per_week` number input (min 1, max 20); on advance: `store.updateLifterData({ days_of_week, timezone, max_sessions_per_week })`
- [X] T075 [US4] Implement ExperienceLinkedInStep.tsx in apps/frontend/src/components/onboarding/steps/ExperienceLinkedInStep.tsx — `years_experience` number input (min 0); `linkedin_url` text with Zod pattern `^https://(www\.)?linkedin\.com/in/`; RHF + Zod — T068 must now pass
- [X] T076 [US4] Implement BioStep.tsx in apps/frontend/src/components/onboarding/steps/BioStep.tsx — controlled `textarea` (min 100 / max 500 chars); real-time char count badge; quality indicator text: "Too short" <100, "Getting there" 100–199, "Good" 200–349, "Great" 350+; RHF Zod validates min 100 on submit — T067 must now pass
- [X] T077 [US4] Implement SummaryStep.tsx (Lifter variant — extend same file) — when `path === 'lifter' || path === 'both_lifter_phase'`: render Lifter summary section (expertise, offerings list, availability); "Submit for Verification" calls `POST /api/onboarding/complete`; on success: `store.clearStorage()`; navigate to `/onboarding/verification-pending`

---

## Phase 8: User Story 5 — "Both" Sequential Onboarding

**Story goal**: "Both" user completes full Riser flow, is automatically routed to Lifter flow with role/company pre-filled, ends at Verification Pending. `onboarding_phase` tracks progress across sessions.

**Independent test**: `completeBothRiserPhase()` sets `onboarding_phase = 'both_lifter_phase'` without calling `setOnboardingComplete`; `GET /api/onboarding/status` returns `onboarding_phase`; `RoleCompanyStep` pre-fills role/company in both_lifter_phase; both Riser and Lifter DB data exist for same user at end.

- [X] T078 [US5] Integration test — `completeBothRiserPhase(db, userId, data)`: writes `profiles` + `learning_preferences`; sets `users.onboarding_phase = 'both_lifter_phase'`; does NOT call `setOnboardingComplete`; `GET /api/onboarding/status` for this user returns `{ onboarding_phase: 'both_lifter_phase' }` in apps/backend/src/__tests__/onboarding/both-flow.test.ts
- [X] T079 [US5] Integration test — `getBothPrefilledData(db, userId)` returns `{ current_role, current_company }` from profile written by `completeBothRiserPhase`
- [X] T080 [US5] Integration test — full Both flow: `completeBothRiserPhase()` then `completeLifterOnboarding()`; same user has: `profiles` row (Riser + Lifter columns), `learning_preferences` row, `service_offerings` row, `availability_preferences` row, `verification_status` row
- [X] T081 [US5] Implement `completeBothRiserPhase(db, userId, data)` in apps/backend/src/services/onboarding.service.ts — same profile + learning_preferences write as `completeRiserOnboarding`; additionally: `UPDATE users SET onboarding_phase = 'both_lifter_phase'`; does NOT call `setOnboardingComplete` — T078 must now pass
- [X] T082 [US5] Implement `getBothPrefilledData(db, userId)` in apps/backend/src/services/onboarding.service.ts — queries `profiles.current_role` + `profiles.current_company` for given userId — T079 must now pass
- [X] T083 [US5] Wire `completeBothRiserPhase` into `POST /api/onboarding/complete` for `path: 'both_riser_phase'` branch; extend `GET /api/onboarding/status` to return `onboarding_phase` field for Both users in apps/backend/src/routes/onboarding.ts — T080 must now pass
- [X] T084 [US5] Extend RoleCompanyStep.tsx in apps/frontend/src/components/onboarding/steps/RoleCompanyStep.tsx — when `path === 'both_lifter_phase'`: on mount call `GET /api/onboarding/status`; use returned `current_role`/`current_company` as React Hook Form `defaultValues`; show "From your Riser profile" indicator on those fields; fields remain editable
- [X] T085 [US5] Implement VerificationPendingScreen.tsx in apps/frontend/src/components/onboarding/VerificationPendingScreen.tsx — "Your Lifter profile is under review (24–48 hours)" message; for `isBothUser` prop: banner "Explore the platform as a Riser while we review your Lifter profile"; `statusBadge` prop rendered as a `<Badge>` element for header use
- [X] T086 [US5] Component test — `SummaryStep` with `path === 'both_riser_phase'`: confirm POSTs to correct `both_riser_phase` endpoint; on success calls `store.transitionToBothLifterPhase()`; navigates to Lifter step 1 with "Almost there — now set up your Lifter profile" banner

---

## Phase 9: User Stories 7 & 8 — State Persistence + Verification Pending

**US7 goal**: Browser close + reopen resumes at exact step with all data intact.
**US8 goal**: Lifter in Verification Pending browses read-only Riser content; status badge in header.

- [X] T087 [US7] Integration test (RTL simulate) — set Zustand store to step 3 with Riser data; mock-clear React state; call `useHydrateOnboardingStore()`; assert step is 3 and all riserData fields present in apps/frontend/src/__tests__/onboarding/state-persistence.test.tsx
- [X] T088 [US7] Integration test — `retreatStep` from step 4 returns to step 3; all step 3 data still present; advance back to step 4 retains step 3 edits
- [X] T089 [US8] Component test — `VerificationPendingScreen` renders "24–48 hours" message; with `isBothUser={true}` banner text present; `statusBadge` element present in apps/frontend/src/components/onboarding/__tests__/VerificationPendingScreen.test.tsx
- [X] T090 [US8] API integration test — authenticated Lifter with `verification_status = 'pending'`: `GET /api/feed` returns 200; `POST /api/sessions` returns 403 `{ error: 'verification_pending' }` in apps/backend/src/__tests__/verification-pending.test.ts
- [X] T091 [US8] [P] Write integration test for `GET /api/onboarding/status` in apps/backend/src/__tests__/onboarding/status.test.ts — new user: `{ onboardingComplete: false }`; Lifter post-onboarding: `{ onboardingComplete: true, verificationStatus: 'pending' }`; Riser post-onboarding: `{ onboardingComplete: true, verificationStatus: null }`
- [X] T092 [US8] Implement full `GET /api/onboarding/status` in apps/backend/src/routes/onboarding.ts — queries `users` + left join `verification_status`; returns complete `OnboardingStatusResponse` including `onboarding_phase` for Both users — T091 must now pass
- [X] T093 [US8] [P] Create apps/frontend/src/app/onboarding/verification-pending/page.tsx — renders `<VerificationPendingScreen isBothUser={...} />` with `isBothUser` derived from `GET /api/onboarding/status` response; requires auth; redirects to `/home` if already verified

---

## Phase 10: Polish & Integration

**Goal**: Middleware gate, onboarding layout and dynamic step router, E2E flow tests, CI lint check.

- [X] T094 [P] Write middleware integration test in apps/frontend/src/__tests__/middleware.test.ts — authenticated user with no `onboardingComplete` Clerk claim → redirect to `/onboarding`; with `onboardingComplete: true` → pass-through; unauthenticated → redirect to `/sign-in`; paths `/onboarding/*`, `/api/*`, `/_next/*` bypass gate
- [X] T095 Implement apps/frontend/src/middleware.ts — Next.js Edge Runtime; `matcher` excludes `/sign-in`, `/sign-up`, `/onboarding(/.*)?`, `/api(/.*)?`, `/_next(/.*)?`, `favicon.ico`; reads `onboardingComplete` from `auth().sessionClaims`; redirects incomplete users to `/onboarding` — T094 must now pass
- [X] T096 Implement apps/frontend/src/app/onboarding/layout.tsx — no AppShell; `min-h-screen` full-screen layout; renders `<ProgressBar />` at top; wraps `{children}` in `<StepTransition direction={navDirection} />`; `navDirection` derived from Zustand step comparison
- [X] T097 Implement apps/frontend/src/app/onboarding/page.tsx — calls `useHydrateOnboardingStore()` on mount; reads `consentGiven` from store; if false: renders `<ConsentStep>`; if true and no path: navigates to `/onboarding/1`
- [X] T098 Implement apps/frontend/src/app/onboarding/[step]/page.tsx — routing table mapping `{ step: number, path: OnboardingPath }` to correct step component; passes `onComplete` (calls `store.updateRiserData|LifterData + advanceStep`) and `onBack` (calls `retreatStep`) callbacks; 404 on unknown step
- [X] T099 E2E integration test (RTL) — full Riser flow: consent → type(riser) → role → goal → skills → prefs → summary → confirm; store cleared; redirected to `/rise/loading` in apps/frontend/src/__tests__/onboarding/riser-e2e.test.tsx
- [X] T100 CI lint check — grep for `from '@clerk/'` or `import * from 'clerk'` in `apps/frontend/src/app/onboarding` and `apps/frontend/src/components/onboarding`; fail build if any match found (all Clerk access must route via `libs/auth`)

---

## Phase 11: User Story 5 Scenario 6 — Riser→Lifter Conversion from Dashboard (FR-022)

**Goal**: A fully onboarded Riser can trigger the Lifter onboarding flow from their home dashboard via a "Become a Lifter" prompt. On Lifter completion, `user_type` is updated to `both`. (v2 story #32, added 2026-04-23)

**Independent test**: Complete Riser signs in and calls `POST /api/onboarding/initiate-lifter` → `onboarding_phase` set to `both_lifter_phase`; Riser profile preserved; Lifter onboarding then follows the existing `both_lifter_phase` path; on completion, `user_type = 'both'`.

- [ ] T101 [US5] Write failing integration test in `apps/backend/src/__tests__/onboarding/initiate-lifter.test.ts`: (a) complete Riser (`user_type='riser'`, `onboardingComplete=true`) calls `POST /api/onboarding/initiate-lifter` → `users.onboarding_phase` set to `'both_lifter_phase'`, returns `{ redirectTo: '/onboarding' }`; (b) incomplete Riser → 403; (c) user already `user_type='lifter'` or `'both'` → 409
- [ ] T102 Implement `initiateLifterOnboarding(db, userId)` in `apps/backend/src/services/onboarding.service.ts` — guard: `user_type` must be `'riser'` AND Clerk session `onboardingComplete=true`; throws 403 if guard fails, 409 if already Lifter/Both; sets `users.onboarding_phase = 'both_lifter_phase'`; does NOT update `user_type` yet (updated on Lifter completion via T105); T101 must now pass
- [ ] T103 Implement `POST /api/onboarding/initiate-lifter` route in `apps/backend/src/routes/onboarding.ts` — calls `initiateLifterOnboarding(db, userId)`; returns `{ redirectTo: '/onboarding', message: 'Set up your Lifter profile to start giving back' }`; T101 must now pass
- [ ] T104 [P] Write failing integration test: Riser who has `onboarding_phase = 'both_lifter_phase'` (via T102) calls `POST /api/onboarding/complete` with `path: 'lifter'` → `users.user_type` updated to `'both'`; existing Riser `profiles` row preserved (not overwritten); `verification_status` row created with `status: 'pending'`
- [ ] T105 Extend `completeLifterOnboarding(db, userId, data)` in `apps/backend/src/services/onboarding.service.ts` — within the Drizzle transaction: if `user.user_type === 'riser'` at call time (converted Riser, not original Both user), additionally execute `UPDATE users SET user_type = 'both'`; original Both users (`user_type` already set to `'both'` at role selection) are unaffected; T104 must now pass
- [ ] T106 Write component test for `apps/frontend/src/components/home/BecomeLifterPrompt.tsx` — renders "Become a Lifter" CTA card when `userType === 'riser'`; not rendered when `userType === 'lifter'` or `'both'`; clicking CTA calls `POST /api/onboarding/initiate-lifter` and navigates to `/onboarding` on success; shows loading state during request
- [ ] T107 Implement `apps/frontend/src/components/home/BecomeLifterPrompt.tsx` — conditionally rendered CTA card for complete Risers; copy: "Expand your impact — become a Lifter"; on click: `POST /api/onboarding/initiate-lifter`, on success `router.push('/onboarding')`; uses design tokens only (no raw hex/px); T106 must now pass

> **Note — spec 003 handoff**: Wiring `BecomeLifterPrompt` into the Riser home dashboard is a dependency of spec 003 (Home & Rise). The component is built here; the dashboard integration task belongs to spec 003's Phase D (Recommended Mentors / profile widgets). Cross-reference when executing spec 003.

---

## Phase 12: Coverage Gaps — Performance, Accessibility, and Regression Tests

**Goal**: Close the three coverage gaps identified in the spec analysis: SC-005 performance assertion, Lighthouse accessibility CI, and a regression guard on the ServiceOfferings category count fix.

- [ ] T108 [P] Write regression test in apps/frontend/src/__tests__/onboarding/service-offerings-categories.test.tsx — render `ServiceOfferingsStep`; assert the category chip grid renders exactly 5 options (career_coaching, interview_prep, skill_building, resume_review, mock_interview) and does NOT render any of the removed values (career_guidance, skill_coaching, networking, portfolio_review, salary_negotiation, other); guards against FR-014 count regression
- [ ] T109 [P] Write integration test in apps/backend/src/__tests__/onboarding/both-phase-persistence.test.ts — simulate browser close between `completeBothRiserPhase` and `completeLifterOnboarding`; on reconnect, `GET /api/onboarding/status` returns `{ onboarding_phase: 'both_lifter_phase' }`; Riser profile data is intact; Lifter step data resumed from Zustand localStorage store (tests `persist` middleware rehydration via `useHydrateOnboardingStore`) — covers SC-003 for the Both path
- [ ] T110 Write performance test in apps/backend/src/__tests__/onboarding/verification-pending-perf.test.ts — seed a freshly submitted Lifter user; time the round-trip for `GET /api/onboarding/status` (which powers the Verification Pending screen); assert response time < 500 ms under simulated 4G latency (using `node-fetch` with `--network-conditions` or equivalent); covers SC-005 (3s end-to-end budget; 500ms server budget leaves 2.5s for frontend rendering on 4G)
- [ ] T111 Add Lighthouse CI configuration in apps/frontend/lighthouserc.json — assert `accessibility ≥ 0.95` for all onboarding routes (`/onboarding`, `/onboarding/[step]`); integrate as a separate `npx lhci autorun` step in CI after `npm run build`; covers Constitution IV (Lighthouse ≥ 95 accessibility) and FR-011

---

## Dependencies

```
Phase 1: Setup (T001–T005)
  └─► Phase 2: Foundational (T006–T024)
        ├─► Phase 3: US1 Consent Gate (T025–T035)
        │     └─► Phase 5: US2 Type Selection (T044–T046)
        │           └─► Phase 6: US3 Riser (T047–T061) ──────────────────┐
        │           └─► Phase 7: US4 Lifter (T062–T077) ─────────────────┤
        │                 └─► Phase 8: US5 Both (T078–T086)               │
        │                 └─► Phase 11: US5-S6 Riser→Lifter (T101–T107) ◄─┘
        ├─► Phase 4: US6 Auth Audit (T036–T043)          [independent]
        ├─► Phase 9: US7+US8 Persistence+Pending (T087–T093)
        ├─► Phase 10: Polish (T094–T100)                 [last — depends on all]
        └─► Phase 12: Coverage Gaps (T108–T111)          [parallel with Phase 10; needs Phases 7+10]
```

**Same-file ordering**: `onboarding.service.ts` receives all service methods (completeRiserOnboarding, completeLifterOnboarding, completeBothRiserPhase, getBothPrefilledData, requireConsent) across multiple phases. Implement in order: requireConsent (T026) → completeRiserOnboarding (T054) → completeLifterOnboarding (T069) → completeBothRiserPhase (T081) → getBothPrefilledData (T082).

## Parallel Execution Examples

**Phase 2 DB schema** — T006, T007, T008, T009 touch different schema files:
```
Agent A: T006 learning_preferences table (onboarding.ts)
Agent B: T007 availability_preferences table (onboarding.ts)
Agent C: T008 service_offerings table (service-offerings.ts)
Agent D: T009 profiles new columns (profiles.ts)
```

**Phase 2 types + adapter** — T015, T016, T017, T020, T021 in different libs:
```
Agent A: T015–T017 (libs/types Zod schemas)
Agent B: T020–T021 (libs/auth adapter extension)
```

**Phase 6 US3 components** — T056–T059 touch different files:
```
Agent A: T056 RoleCompanyStep.tsx
Agent B: T057 CareerGoalStep.tsx
Agent C: T058 SkillsIndustryStep.tsx
Agent D: T059 LearningPrefsStep.tsx
```

**Phase 7 US4 components** — T071–T076 touch different files:
```
Agent A: T071 AccomplishmentsStep.tsx
Agent B: T072 ExpertiseStep.tsx
Agent C: T073 ServiceOfferingsStep.tsx
Agent D: T074 AvailabilityStep.tsx + T075 ExperienceLinkedInStep.tsx + T076 BioStep.tsx
```

## Implementation Strategy

**MVP** (Phase 1–3): DB baseline + types + consent gate — DPDP compliance backbone; 14 tasks.

**Sprint increment**: US1 → US6 → US2 → US3 → US4 → US5 → US7+US8 → Polish. Each user story phase is independently testable once Phase 2 is complete.

**TDD**: Red (write failing test) → Green (implement) → Refactor. Every test task is listed before its paired implementation task. Do not skip.
