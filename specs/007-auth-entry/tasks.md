# Tasks: Auth Entry — Landing, OAuth, and New vs Returning User Routing

**Input**: Design documents from `specs/007-auth-entry/`
**Prerequisites**: plan.md ✅ spec.md ✅ data-model.md ✅ contracts/ ✅ research.md ✅ quickstart.md ✅

**TDD**: Test tasks precede every implementation task (Constitution XIV — non-negotiable).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no shared dependencies)
- **[Story]**: User story label (US1–US5)

---

## Phase 1: Setup

**Purpose**: Shared type contracts, constants, and seed infrastructure. No user story work begins until Phase 2 is complete.

- [X] T001 Create `libs/constants/auth.ts` — export `REDIRECT_PATHS`, `PLAN_TIERS`, `RATE_LIMIT_WINDOWS`, `OAUTH_PROVIDERS` as named constants (no magic strings in feature code)
- [X] T002 [P] Create `libs/types/src/auth-entry.ts` — Zod schemas for all types in `specs/007-auth-entry/contracts/auth-entry-api.ts` (`AuthCallbackQuery`, `AuthCallbackOutcome`, `LinkAccountConfirmRequest`, `LinkAccountConfirmResponse`, `AuthStatusResponse`, `AuthErrorResponse`); export from `libs/types/src/index.ts`
- [X] T003 [P] Create `apps/backend/src/db/scripts/seed-auth-entry.ts` — 5 seed users per `quickstart.md` (returningRiser, returningLifter, dedupUser, appleRelayUser, discoverUser); idempotent (`INSERT … ON CONFLICT DO NOTHING`)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: DB schema, migrations, rate limiting middleware, Clerk config verification. MUST be complete before any user story phase begins.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T004 Create `apps/backend/src/db/schema/oauth-providers.ts` — Drizzle schema for `oauth_providers` table per `data-model.md` (uuid PK, user_id FK, provider, provider_id, email nullable, is_primary, linked_at; unique constraint on `(provider, provider_id)`)
- [X] T005 [P] Create `apps/backend/src/db/schema/plan-selections.ts` — Drizzle schema for `plan_selections` table per `data-model.md` (uuid PK, oauth_state unique, plan_tier, created_at, expires_at)
- [X] T006 Run `npx drizzle-kit generate` to produce migration files for `oauth_providers` and `plan_selections`; verify SQL output matches `data-model.md` constraints
- [X] T007 Create raw SQL migration file to extend `audit_logs` action enum with: `sign_in`, `sign_up`, `auth_failure`, `account_linked`, `link_attempted`; add to Drizzle migrations sequence
- [X] T008 [P] Create `apps/backend/src/middleware/auth-rate-limit.ts` — `rate-limiter-flexible` Redis-backed middleware; uniform 5 req/min/IP on all `/api/auth/*` routes (FR-019: consistent limit across callback, link-account, link-account/confirm, sign-out — no per-endpoint variation); returns HTTP 429 + `Retry-After` header on breach; middleware applied to all `/api/auth/*` route registrations
- [X] T009 [P] Write integration test verifying Clerk session configuration (FR-008): assert that all `Set-Cookie` response headers from `/api/auth/callback` carry `HttpOnly` and `Secure` flags; assert no auth token appears in the JSON response body or a non-HttpOnly cookie; document Clerk dashboard setting for refresh token rotation in a comment above the test
- [X] T010 Apply migrations: `npx drizzle-kit migrate`; verify tables exist with correct schema; verify enum extension applied to `audit_logs`

**Checkpoint**: Run `apps/backend/src/db/scripts/seed-auth-entry.ts` — all 5 seed users created without errors.

---

## Phase 3: User Story 1 — New Visitor Signs In via Path A (Priority: P1) 🎯 MVP

**Goal**: A new visitor can land on the platform, select an OAuth provider, complete sign-in, and arrive at Role Selection with a new account created.

**Independent Test**: Seed no users. Navigate to landing page → click "Sign In" → complete Google OAuth (test mode) → verify new user row in DB, `oauth_providers` row with `is_primary = true`, `sign_up` audit log entry, and redirect to `/onboarding`.

- [X] T011 Write failing tests for `apps/backend/src/services/auth/dedup.service.ts`: (a) new user — no match on provider_id or email → returns `'new_user'`; (b) existing provider_id match → returns `'returning_user'`; (c) email match different provider → returns `'dedup_collision'`; (d) Apple relay email NOT used as dedup key
- [X] T012 Implement `apps/backend/src/services/auth/dedup.service.ts` — two-phase DB lookup per `research.md` Decision 2; Apple relay exclusion via `NOT LIKE '%privaterelay.appleid.com'`; all T011 tests pass
- [X] T013 Write failing tests for `apps/backend/src/services/auth/routing.service.ts`: maps each `dedup.service` outcome to correct `AuthCallbackOutcome` type; Path B state decoding extracts `planTier` from state string
- [X] T014 [P] Write failing tests for `apps/backend/src/services/auth/linkedin-import.service.ts`: (a) full import — all fields populated; (b) partial import — missing fields silently omitted; (c) timeout at 3s — returns empty object, does not throw
- [X] T015 Implement `apps/backend/src/services/auth/routing.service.ts` — outcome mapping + state decode (`{csrfNonce}:{planTier?}`) per `research.md` Decision 1; all T013 tests pass
- [X] T016 Implement `apps/backend/src/services/auth/linkedin-import.service.ts` — 3s hard timeout via `Promise.race`; silent field omission; no throw on failure; all T014 tests pass
- [X] T017 Write failing integration test for `GET /api/auth/callback` (new user, Google): validates CSRF state and marks nonce consumed after first use (second identical request → 400, asserts replay prevention); creates user + oauth_providers row; writes `sign_up` audit log; returns 302 → `/onboarding`
- [X] T018 Implement `apps/backend/src/routes/auth/callback.ts` — full routing logic: state validation (mark CSRF nonce consumed after first use; replay → 400) → dedup check → account creation (idempotent) → audit log write → redirect; applies auth-rate-limit middleware; T017 test passes
- [X] T019 [P] Create `apps/frontend/src/components/auth/OAuthProviderList.tsx` — renders Google, LinkedIn (highlighted/recommended), Apple buttons; reads provider list from `OAUTH_PROVIDERS` constant (no hardcoded strings)
- [X] T020 Create `apps/frontend/src/app/auth/page.tsx` — OAuth provider selection screen using `OAuthProviderList`; initiates OAuth redirect per selected provider

---

## Phase 4: User Story 2 — Path B Plan Selection Persistence (Priority: P1)

**Goal**: A visitor who clicks a paid-plan CTA before signing in has their plan selection preserved through the OAuth redirect and visible as a badge throughout onboarding.

**Independent Test**: Click "Get Rise" on Pricing section → complete Google OAuth → verify plan badge visible on onboarding screen and plan_selections row consumed from DB.

- [X] T021 Write failing tests for `apps/frontend/src/lib/plan-selection.ts`: (a) `encodePlanInState(nonce, 'rise')` → `'nonce:rise'`; (b) `decodePlanFromState('nonce:rise')` → `{ nonce: 'nonce', planTier: 'rise' }`; (c) `decodePlanFromState('nonce')` → `{ nonce: 'nonce', planTier: undefined }` (Path A, no plan)
- [X] T022 Implement `apps/frontend/src/lib/plan-selection.ts` — encode/decode helpers per `research.md` Decision 1; all T021 tests pass
- [X] T023 [P] Create `apps/frontend/src/components/landing/PlanBadge.tsx` — displays plan tier name (e.g., "Rise plan selected"); uses design tokens only (no raw hex/px); visible when `planTier` prop is set
- [X] T024 [P] Create `apps/frontend/src/components/landing/PricingSection.tsx` — reads tier names and prices from pricing config file (not hardcoded); each paid-plan CTA calls `encodePlanInState` and initiates OAuth with encoded state; Discover CTA initiates Path A OAuth (no plan encoding)
- [X] T025 Create `apps/frontend/src/components/landing/HeroSection.tsx` — brand messaging "We Lift. You Rise.", value proposition, "Sign In" CTA (Path A)
- [X] T026 Create `apps/frontend/src/app/page.tsx` — Server Component; renders `HeroSection` + `PricingSection`; "Sign In" CTAs in header and hero; Lighthouse ≥95 target
- [X] T027 Write failing integration test for `GET /api/auth/callback` with Path B state (`nonce:rise`): verifies plan decoded from state, `plan_selections` row created, plan badge prop available in redirect response
- [X] T028 Extend `apps/backend/src/routes/auth/callback.ts` to handle Path B: decode plan from state → create `plan_selections` row → attach plan to session; T027 test passes
- [X] T029 Write failing integration test: Path B plan badge still present after auth failure (`plan_selections` row survives provider error) — **cross-phase note**: this test will remain failing until T046 (Phase 7) implements the failure-path plan preservation logic

---

## Phase 5: User Story 3 — Returning User Signs Back In (Priority: P1)

**Goal**: A returning user with an existing account signs in and is routed to their dashboard in under 3 seconds. Incomplete onboarding resumes at the correct step.

**Independent Test**: Use seeded `returningRiser` user. Complete Google OAuth. Verify redirect to `/home` with no new DB rows and `sign_in` audit log written in <3s.

- [X] T030 Write failing integration test for `GET /api/auth/callback` (returning user, provider_id match): no new users row, `sign_in` audit log written, redirect to role-specific dashboard (`/home` for riser, `/rise` for lifter)
- [X] T031 [P] Write failing integration test for returning user with incomplete onboarding: redirect to `/onboarding?step=N` (last incomplete step)
- [X] T032 Extend `apps/backend/src/services/auth/routing.service.ts` for returning-user path: check onboarding completion via `libs/auth/adapter.ts`; route to dashboard or resume step; T030 + T031 tests pass
- [X] T033 Write failing unit tests for `apps/backend/src/routes/auth/status.ts`: (a) authenticated user → returns `{ authenticated: true, userType, onboardingComplete, planTier }`; (b) unauthenticated request → returns `{ authenticated: false }`; (c) all three user types (riser, lifter, both) return the correct `userType`
- [X] T034 [P] Implement `apps/backend/src/routes/auth/status.ts` — `GET /api/auth/status`; returns `AuthStatusResponse`; used by landing page to show "Go to App" for signed-in users; T033 tests pass
- [X] T035 Write performance test: `GET /api/auth/callback` for returning user completes (DB read + audit log write + redirect) in <3s under normal load — asserts SC-002

---

## Phase 6: User Story 4 — Cross-Provider Account Deduplication (Priority: P2)

**Goal**: A user who tries to sign in with a different provider using the same email is shown the Link Account screen rather than creating a duplicate account.

**Independent Test**: Use seeded `dedupUser` (Google, `shared@example.com`). Attempt LinkedIn OAuth with same email. Verify `link_attempted` audit log written, no new users row, redirect to `/auth/link-account`.

- [X] T036 Write failing integration tests for dedup collision: (a) email match → redirect to `/auth/link-account`, `link_attempted` audit log, no new users row; (b) Apple relay email NOT treated as dedup key → new account created
- [X] T037 Write failing unit tests for `apps/backend/src/services/auth/link-account.service.ts`: (a) `encodeLink(nonce, pendingId)` → `'{nonce}:link:{pendingId}'`; (b) decode extracts `pendingProviderId`; (c) re-auth initiation builds correct provider redirect URL with encoded link state; (d) link confirmation rejects if re-authed user identity does not match the existing account
- [X] T038 Implement `apps/backend/src/services/auth/link-account.service.ts` — state encoding (`{nonce}:link:{pendingProviderId}`), re-auth initiation redirect, confirmation logic (validates re-auth identity matches existing account, inserts secondary `oauth_providers` row, writes `account_linked` audit log); all T037 tests pass
- [X] T039 Write failing integration test for `GET /api/auth/link-account`: pending link intent read from session; redirects to original provider with encoded link state parameter; returns 429 on 6th request from same IP within one minute
- [X] T040 Implement `apps/backend/src/routes/auth/link.ts` — `GET /api/auth/link-account`; validates pending link intent from session; redirects to original provider with `link` state; applies auth-rate-limit middleware; T039 test passes
- [X] T041 Write failing integration test for `POST /api/auth/link-account/confirm`: secondary provider row added to `oauth_providers`, `account_linked` audit log written, user signed in to their original account, response matches `LinkAccountConfirmResponse` shape
- [X] T042 Implement `apps/backend/src/routes/auth/link-confirm.ts` — `POST /api/auth/link-account/confirm`; validates state, confirms re-auth identity matches existing account, inserts secondary `oauth_providers` row, writes `account_linked` audit log; returns `LinkAccountConfirmResponse`; T041 test passes
- [X] T043 [P] Create `apps/frontend/src/components/auth/LinkAccountScreen.tsx` — shows existing provider name, two option buttons: "Link [New Provider] to my account" and "Cancel — sign in with [Original Provider]"; uses design tokens only
- [X] T044 Create `apps/frontend/src/app/auth/link-account/page.tsx` — renders `LinkAccountScreen`; reads pending provider from session; handles both option actions

---

## Phase 7: User Story 5 — Auth Failure Recovery (Priority: P2)

**Goal**: Any auth failure (provider error, cancellation, network loss) shows a clear recovery screen. Path B plan selection is not lost.

**Independent Test**: Simulate provider error in test mode. Verify `auth_failure` audit log (IP + reason, no user_id), recovery screen rendered with three CTAs, and — for Path B user — plan badge visible on the error screen.

- [X] T045 Write failing unit tests for auth failure handling: (a) provider error → `auth_failure` audit log with IP + reason, no user_id; (b) state mismatch → 400 response; (c) rate limit → 429 + Retry-After header
- [X] T046 Extend `apps/backend/src/routes/auth/callback.ts` failure paths: write `auth_failure` audit log; return correct `AuthErrorResponse` shape; preserve Path B plan in session (resolves T029 failing test); T045 tests pass
- [X] T047 Write failing integration test: 6 consecutive requests from same IP to `/api/auth/callback` → first 5 succeed (or redirect), 6th returns 429 with `Retry-After` header — asserts FR-019
- [X] T048 Extend `apps/backend/src/middleware/auth-rate-limit.ts` to pass T047 (confirm middleware order is correct; verify `Retry-After` value = `Math.ceil(msBeforeNext / 1000)`)
- [X] T049 [P] Create `apps/frontend/src/app/auth/error/page.tsx` — failure recovery screen: plain-language error message, three CTAs (Retry with [provider], Choose different provider, Go back), `PlanBadge` visible if Path B
- [X] T050 Write failing integration test: Path B user hits auth failure → `plan_selections` row still present → plan badge visible on retry → T049 page renders correctly

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T051 Write failing integration test for `POST /api/auth/sign-out`: calls `adapter.signOut(userId)`, writes `sign_out` audit log entry, returns 302 → `/`, subsequent `GET /api/auth/status` returns `{ authenticated: false }`
- [X] T052 Implement `apps/backend/src/routes/auth/sign-out.ts` — `POST /api/auth/sign-out`; calls `adapter.signOut(userId)`; writes `sign_out` audit log; returns 302 → `/`; T051 test passes
- [X] T053 [P] Create `apps/frontend/src/app/upgrade/page.tsx` — stub upgrade confirmation screen for Path B returning lower-tier users; displays plan badge and placeholder copy ("Complete your upgrade to activate [Plan]"); links to full billing flow (spec 006)
- [X] T054 Write failing unit tests for `apps/backend/src/workers/plan-selections-cleanup.worker.ts`: (a) rows with `expires_at < NOW()` are deleted; (b) rows with `expires_at >= NOW()` are NOT deleted; (c) idempotency — running the job twice produces the same outcome with no additional side effects; (d) job emits structured log with job ID, start time, and completion status — no PII in payload
- [X] T055 Create BullMQ job `apps/backend/src/workers/plan-selections-cleanup.worker.ts` — nightly cron (`0 2 * * *`); deletes `plan_selections` rows where `expires_at < NOW()`; idempotent (`DELETE WHERE expires_at < NOW()` is safe to re-run); dead-lettered on failure; no PII in logs; T054 tests pass
- [X] T056 [P] Add `plan-selections-cleanup` to BullMQ queue registration in `apps/backend/src/workers/index.ts`
- [X] T057 Run Lighthouse CI on `apps/frontend/src/app/page.tsx` (landing page); assert score ≥ 95 on performance, accessibility, best practices, and SEO — asserts Constitution IV
- [X] T058 [P] E2E Playwright test (`tests/e2e/auth-path-a.spec.ts`): new user → landing → OAuth (Google test mode) → Role Selection; asserts new user DB row + `sign_up` audit log; asserts total wall-clock time from landing page load to `/onboarding` arrival is under 60 seconds — asserts SC-001
- [X] T059 [P] E2E Playwright test (`tests/e2e/auth-path-b.spec.ts`): Rise CTA → OAuth → plan badge visible on onboarding screen
- [X] T060 [P] E2E Playwright test (`tests/e2e/auth-dedup.spec.ts`): LinkedIn sign-in with `shared@example.com` → Link Account screen shown, no duplicate account
- [X] T061 [P] E2E Playwright test (`tests/e2e/auth-failure.spec.ts`): provider error simulation → recovery screen with three CTAs; Path B plan badge present

---

## Dependencies

```
Phase 1 (T001–T003)
  └── Phase 2 (T004–T010)  ← Foundational, blocking all user stories
        ├── Phase 3 / US1 (T011–T020)  ← Path A sign-in, new user
        │     └── Phase 4 / US2 (T021–T029)  ← Path B plan persistence (builds on callback route)
        │           └── Phase 5 / US3 (T030–T035)  ← Returning user (extends routing.service)
        │                 ├── Phase 6 / US4 (T036–T044)  ← Link Account (extends dedup.service)
        │                 └── Phase 7 / US5 (T045–T050)  ← Failure recovery (extends callback route)
        └── Phase 8 / Polish (T051–T061)  ← After all stories complete
```

**Cross-phase test dependency**: T029 (Phase 4) writes a failing test whose implementation is in T046 (Phase 7). This is intentional — the test documents the requirement early; it passes once T046 is complete.

## Parallel Execution Opportunities

**Within Phase 2**: T004 + T005 + T008 + T009 can run in parallel (different files, no shared state).
**Within Phase 3**: T014 (linkedin-import tests) + T019 (OAuthProviderList component) can run in parallel.
**Within Phase 4**: T023 (PlanBadge) + T024 (PricingSection) can run in parallel.
**Within Phase 6**: T037 (link-account.service tests) can start in parallel with T036 (dedup collision tests); T043 (LinkAccountScreen component) can run in parallel with T041–T042.
**Within Phase 8**: T058–T061 E2E tests can run in parallel after all story phases complete.

## Implementation Strategy

**MVP** = Phase 1 + Phase 2 + Phase 3 (T001–T020) — delivers a working Path A new-user sign-in with account creation, audit logging, replay-safe CSRF, and the landing page sign-in CTA. This is independently demonstrable.

**Full PI 1 scope** = all phases (T001–T061), 61 tasks total.

| Phase | Story | Tasks | MVP? |
|---|---|---|---|
| 1 | Setup | T001–T003 | ✅ |
| 2 | Foundation | T004–T010 | ✅ |
| 3 | US1 Path A | T011–T020 | ✅ |
| 4 | US2 Path B | T021–T029 | — |
| 5 | US3 Return | T030–T035 | — |
| 6 | US4 Dedup | T036–T044 | — |
| 7 | US5 Failure | T045–T050 | — |
| 8 | Polish | T051–T061 | — |

**Total**: 61 tasks (T001–T061)
