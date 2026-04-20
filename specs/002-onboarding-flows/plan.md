# Implementation Plan: Onboarding Flows

**Branch**: `002-onboarding-flows` | **Date**: 2026-04-17 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/002-onboarding-flows/spec.md`

---

## Summary

**Updated 2026-04-20** (alignment pass — source of truth: docs/user-stories-phase-1-revised.csv)

Deliver the complete post-authentication onboarding experience for all three user types. This sprint covers: a DPDP Act 2023 consent gate (step 0, blocks all profile writes), three branching flows (Riser 5-step, Lifter 8-step, "Both" = Riser first → Lifter queued sequentially), client-side state persistence via Zustand + localStorage, a Next.js Edge Runtime onboarding gate, SOC 2 auth event audit trail via Clerk webhooks, and a Verification Pending state for Lifter and "Both" users.

**Alignment changes from CSV (2026-04-20)**:
- Riser Screen A: resume upload zone (PDF/DOCX) added; parser auto-fills role/company/skills
- Riser Screen B: career ambition free-text field added alongside target role + timeline
- Riser Screen C: "skills to develop" selector removed — skill gap analysis is AI-generated, not user-input; industry + professional function dropdowns added
- Lifter flow: Accomplishments step added (key achievements, accomplishment tags, certifications)
- Lifter flow: Service Offerings step added (multi-offering builder: title, category, duration, price, description, format)
- "Both" path: sequential (Riser full flow → Lifter full flow with pre-filled role/company), not a merged 9-step path
- New DB table: `service_offerings` (multiple rows per Lifter)
- New DB columns on `profiles`: `industry`, `professional_function`, `career_ambition`, `resume_parsed`, `key_achievements`, `certifications`

---

## Technical Context

**Language/Version**: TypeScript 5.x (frontend + backend + libs)

**Sprint 1 dependencies (unchanged)**:
- Frontend: Next.js (App Router), React 19, Tailwind 4, Zustand, React Query
- Backend: Express 4.x, pino + pino-http, rate-limiter-flexible, ioredis
- DB/ORM: PostgreSQL 16, Drizzle ORM, drizzle-kit
- Shared: Zod 3.x, NX workspace
- Auth: Clerk SDK (behind `libs/auth/adapter.ts`)

**New dependencies (Sprint 2 additions)**:
- Frontend:
  - `zustand` persist middleware (already a dependency; `persist` API newly used)
  - `react-hook-form` 7.x — per-step form management with Zod resolvers
  - `@hookform/resolvers` — bridges RHF with Zod schemas
  - `@headlessui/react` — accessible `Combobox` component (skills multi-select)
  - `@headlessui/tailwindcss` — state-based Tailwind modifiers (`ui-selected:`, `ui-active:`)
- Backend:
  - `svix` — Clerk webhook signature verification (one-line verify API)

**No new infrastructure**: Clerk webhooks are configured in the Clerk dashboard (no new servers or queues). `svix` verifies the signature on the existing Express backend.

**Storage**: PostgreSQL (primary) — 2 new tables (`learning_preferences`, `availability_preferences`); `audit_logs` enum extended. No Redis usage in this sprint beyond Sprint 1 rate-limiting.

**Testing**: Vitest (unit + integration), React Testing Library (component step tests), testcontainers (DB integration for new tables)

**Target Platform**: Same as Sprint 1 — Cloud Run (backend), Vercel/VM (frontend), Cloud SQL (DB)

**Performance Goals**:
- Verification Pending screen loads within 3s on simulated 4G India (SC-005)
- Onboarding state rehydration <100ms (localStorage read is synchronous)
- Svix signature verification <5ms overhead per webhook event

**Constraints**:
- No direct Clerk SDK imports in onboarding components — all auth via `libs/auth/adapter.ts`
- No PII in audit log payload fields beyond `user_id`
- Onboarding state keyed by authenticated user ID in localStorage (`onboarding_${userId}`)
- `onboardingComplete` Clerk session claim set server-side via Clerk Backend SDK (in `libs/auth`)
- CSS-only step transitions — no Framer Motion (App Router `AnimatePresence` incompatibility)
- Zustand `skipHydration: true` on the persist store — prevents SSR/hydration mismatch in Next.js

---

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Impact Over Revenue | ✅ Pass | User-facing language is "consent to continue", "submit for verification" — no transactional language |
| II. AI Enhances, Never Replaces | ✅ Pass | Bio quality indicator is client-side heuristic only — AI bio scoring deferred |
| III. Three User Types | ✅ Pass | All three paths (Riser/Lifter/Dual) fully specified; each path explicitly handled |
| IV. Mobile-First, India-Optimised | ✅ Pass | FR-011 mandates full-screen mobile layout + touch targets; step components extend Sprint 1 tokens |
| V. Config-Driven Navigation | ✅ Pass | No nav changes in this sprint; onboarding is pre-nav (gate-protected pre-completion) |
| VI. Global Design Tokens | ✅ Pass | All step UI uses Sprint 1 tokens — no new hardcoded values; `@headlessui/tailwindcss` styled via `ui-selected:bg-accent-cyan/20` |
| VII. Data Integrity via PostgreSQL+ORM | ✅ Pass | New tables (`learning_preferences`, `availability_preferences`) via Drizzle schema + `drizzle-kit generate`; no ad-hoc DDL |
| VIII. Compliance-First (DPDP/GDPR/SOC2) | ✅ Pass | Consent gate (FR-001–FR-003) is P1; `requireConsent()` call precedes every profile write; auth audit trail covers all 5 event types (FR-017); audit records are append-only (Sprint 1 trigger) |
| IX. Graceful Degradation | ✅ Pass | Svix webhook failure: Clerk retries automatically; adapter logs and re-enqueues on error. Onboarding gate: if Clerk session claim unavailable, redirects to sign-in (safe fail) |
| X. Shared Type Contracts | ✅ Pass | `OnboardingState`, `LearningPreferences`, `AvailabilityPreferences`, `ClerkWebhookEvent` all added to `libs/types`; no duplicated interface definitions |
| XI. Background Job Design | ✅ Pass | No new BullMQ jobs in this sprint |
| XII. Rate Limiting | ✅ Pass | `POST /api/onboarding/complete` and `POST /api/webhooks/clerk` covered by Sprint 1 general rate-limit middleware (100 req/min auth'd); webhook endpoint additionally gated by Svix signature (cryptographic, not rate-based) |
| XIII. Clean Code / Shallow Nesting | ✅ Pass | Step components are single-responsibility (one RHF form each); Zustand store slice is isolated; webhook handler maps to single function per event type |
| XIV. TDD (NON-NEGOTIABLE) | ✅ Pass | All step components, Zustand store, webhook handler, and API routes have failing tests written before implementation |

**Post-Design Re-check**: All gates pass. `skipHydration: true` on the Zustand persist store is documented in Complexity Tracking as a deliberate SSR workaround.

---

## Project Structure

### Documentation (this feature)

```text
specs/002-onboarding-flows/
├── plan.md              # This file
├── research.md          # Phase 0: technology decisions (7 decisions)
├── data-model.md        # Phase 1: new tables + audit_logs enum extension
├── contracts/           # Phase 1: TypeScript interfaces & Zod schemas
│   ├── onboarding-state.ts   # Zustand store type + step payload types
│   ├── onboarding-api.ts     # POST /api/onboarding/complete, GET /api/onboarding/status
│   └── clerk-webhook.ts      # Svix payload types for all 5 auth event types
├── checklists/
│   └── requirements.md  # Specification quality checklist (all pass)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code Changes (Sprint 2 additions — updated 2026-04-20)

```text
apps/
├── frontend/
│   ├── src/
│   │   ├── middleware.ts                        # Next.js Edge Runtime onboarding gate (FR-005)
│   │   ├── app/
│   │   │   └── onboarding/
│   │   │       ├── layout.tsx                   # Onboarding shell (progress bar, no AppShell)
│   │   │       ├── page.tsx                     # Consent step (step 0)
│   │   │       └── [step]/
│   │   │           └── page.tsx                 # Dynamic step router
│   │   ├── stores/
│   │   │   └── onboarding.store.ts              # Zustand persist slice; path: riser|lifter|both_riser_phase|both_lifter_phase
│   │   └── components/
│   │       └── onboarding/
│   │           ├── StepTransition.tsx           # CSS transition wrapper (direction prop)
│   │           ├── ProgressBar.tsx              # Step X of Y indicator (FR-006)
│   │           ├── steps/
│   │           │   ├── ConsentStep.tsx          # Step 0 — consent opt-in (FR-001–FR-003)
│   │           │   ├── TypeSelectionStep.tsx    # Step 1 — Riser/Lifter/Both (FR-012)
│   │           │   ├── RoleCompanyStep.tsx      # Screen A — current role + company + resume upload zone
│   │           │   ├── CareerGoalStep.tsx       # Screen B (Riser) — target role + career ambition + timeline
│   │           │   ├── SkillsIndustryStep.tsx   # Screen C (Riser) — current skills grid + industry/function dropdowns (NO skills_to_develop)
│   │           │   ├── LearningPrefsStep.tsx    # Screen D (Riser) — session style + frequency
│   │           │   ├── AccomplishmentsStep.tsx  # Screen D (Lifter) — key achievements + accomplishment tags + certifications (NEW)
│   │           │   ├── ExpertiseStep.tsx        # Screen E (Lifter) — expertise areas (max 5) + industries + functions
│   │           │   ├── ServiceOfferingsStep.tsx # Screen F (Lifter) — multi-offering builder: title/category/duration/price/desc/format (NEW)
│   │           │   ├── AvailabilityStep.tsx     # Screen G (Lifter) — days/timezone/max sessions
│   │           │   ├── ExperienceLinkedInStep.tsx # Screen H (Lifter) — years + LinkedIn URL
│   │           │   └── SummaryStep.tsx          # Final step — confirm + submit
│   │           └── VerificationPendingScreen.tsx # Post-Lifter/"Both" onboarding state (FR-021)
│   │
├── backend/
│   ├── src/
│   │   ├── routes/
│   │   │   ├── onboarding.ts                    # POST /api/onboarding/complete + GET /api/onboarding/status
│   │   │   └── webhooks/
│   │   │       └── clerk.ts                     # POST /api/webhooks/clerk (Svix-verified)
│   │   ├── services/
│   │   │   └── onboarding.service.ts            # Saves profile + preferences + service_offerings in transaction; handles both_riser_phase / both_lifter_phase
│   │   └── db/
│   │       └── schema/
│   │           ├── onboarding.ts                # learning_preferences + availability_preferences tables
│   │           └── service-offerings.ts         # service_offerings table (NEW — multiple rows per Lifter)
│   │
libs/
├── types/
│   └── src/
│       └── index.ts                             # Extended: OnboardingState (+ both_riser/lifter paths), LearningPreferences,
│                                                #   AvailabilityPreferences, ServiceOffering, ClerkWebhookEvent
└── auth/
    └── src/
        └── adapter.ts                           # Extended: setOnboardingComplete(userId), logAuthEvent()
```

---

## Complexity Tracking

| Item | Justification |
|------|---------------|
| `skipHydration: true` on Zustand persist store | Next.js SSR renders on the server without access to `localStorage`. Without `skipHydration`, the server-rendered HTML contains empty store state, then the client rehydrates with localStorage data — causing a React hydration mismatch error. `skipHydration: true` defers rehydration to a `useEffect` call, eliminating the mismatch. This is the documented Zustand pattern for Next.js App Router. |
| CSS transitions instead of Framer Motion | Framer Motion's `AnimatePresence` has known exit-animation issues with Next.js App Router's navigation model. Since onboarding steps share the same component tree (not route-level transitions), CSS `opacity + translateX` transitions are simpler, 50KB lighter, and reliable. See research.md Decision 3. |
| Hybrid auth audit logging (webhooks + adapter) | Sign-in, sign-out, sign-up, and token-refresh events are best captured via Clerk webhooks (server-to-server, reliable delivery). Auth failure events cannot be captured via webhook (Clerk doesn't deliver them externally) — these are caught at the `ClerkAuthAdapter` layer and written directly. This hybrid covers all 5 required event types without redundancy. |

---

## Implementation Phases

### Phase A: DB Schema Extension

**Order**: Drizzle migrations run before any integration tests or backend services.

1. Add `learning_preferences` table to `apps/backend/src/db/schema/onboarding.ts`
2. Add `availability_preferences` table to the same schema file
3. Create `apps/backend/src/db/schema/service-offerings.ts` — `service_offerings` table: `id UUID PK`, `lifter_id UUID FK → users(id)`, `title VARCHAR(100) NOT NULL`, `category VARCHAR(30) CHECK (category IN ('career_coaching','interview_prep','skill_building','resume_review','mock_interview'))`, `duration_minutes INTEGER`, `price_inr INTEGER`, `description TEXT`, `delivery_format VARCHAR(30)`, `is_active BOOLEAN NOT NULL DEFAULT true`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`; index on `(lifter_id, is_active)`
4. Extend `auditActionEnum` in `apps/backend/src/db/schema/audit.ts` with: `SIGN_IN`, `SIGN_OUT`, `SIGN_UP`, `TOKEN_REFRESH`, `AUTH_FAILURE`
5. Add to `profiles` in `apps/backend/src/db/schema/profiles.ts`: `target_role VARCHAR(100)`, `target_timeline VARCHAR(50)`, `career_ambition TEXT`, `industry VARCHAR(100)`, `professional_function VARCHAR(100)`, `resume_parsed BOOLEAN NOT NULL DEFAULT false`, `key_achievements TEXT`, `certifications JSONB NOT NULL DEFAULT '[]'`; **do NOT add `skills_to_develop` here** — it is AI-populated by the Sprint 6 trajectory engine
6. Run `drizzle-kit generate` to produce migration SQL
7. Integration test: run new migration on clean Sprint 1 DB; verify all new tables, extended enum, all new profile columns, `service_offerings` table supports multiple rows per Lifter

### Phase B: Shared Types Extension

**Order**: `libs/types` must be updated before any component or service uses the new types.

1. Add `LearningPreferencesSchema` + `AvailabilityPreferencesSchema` Zod schemas to `libs/types/src/index.ts`
2. Add `ServiceOfferingSchema` — validates title (required), category (enum of 5 values), duration_minutes, price_inr, description, delivery_format; add `ServiceOfferingsPayloadSchema` (array of ServiceOffering, min 1 for Lifter submission)
3. Add `OnboardingStateSchema` (step index, path: `'riser' | 'lifter' | 'both_riser_phase' | 'both_lifter_phase'`, per-step data including `resume_parsed`, `career_ambition`, `industry`, `professional_function`, `accomplishments`, `certifications`, `service_offerings`) to `libs/types/src/index.ts`
4. Add `ClerkWebhookEventSchema` for all 5 event types to `libs/types/src/index.ts`
5. Add `OnboardingCompleteRequestSchema` (extended with Lifter fields: service_offerings array) and `OnboardingStatusResponseSchema` to `libs/types/src/index.ts`
6. Unit tests: Zod schemas parse valid payloads and reject invalid ones for each new type; ServiceOffering schema rejects empty title

### Phase C: Auth Adapter Extension

**Order**: Adapter extension required before webhook handler and middleware gate.

1. Add `setOnboardingComplete(userId: string): Promise<void>` to `AuthAdapter` interface + Clerk implementation in `libs/auth/src/adapter.ts` (calls Clerk Backend SDK `updateUserMetadata`)
2. Add `logAuthEvent(event: AuthEventPayload): Promise<void>` to `AuthAdapter` interface + implementation (writes to `audit_logs` via Drizzle)
3. Unit tests: `setOnboardingComplete` writes correct Clerk session claim; `logAuthEvent` writes correct audit record with no PII beyond `user_id`

### Phase D: Backend Routes + Webhook Handler

**Order**: Routes depend on services; webhook handler depends on Svix and auth adapter.

1. Write `apps/backend/src/services/onboarding.service.ts`:
   - `completeRiserOnboarding(db, userId, data)` — calls `requireConsent()`, writes profile (including `career_ambition`, `industry`, `professional_function`, `resume_parsed`) + learning_preferences in a single transaction; does NOT populate `skills_to_develop`; calls `adapter.setOnboardingComplete(userId)` only for standalone Riser (not for `both_riser_phase`)
   - `completeLifterOnboarding(db, userId, data)` — calls `requireConsent()`, writes profile (background, key_achievements, certifications) + availability_preferences + service_offerings rows (multiple INSERT) + expertise areas in a single transaction; creates verification record; calls `adapter.setOnboardingComplete(userId)`
   - `completeBothRiserPhase(db, userId, data)` — same as `completeRiserOnboarding` but sets `onboarding_phase = 'both_lifter_phase'` instead of marking complete
   - `getBothPrefilledData(db, userId)` — returns role + company from completed Riser profile for pre-fill in Lifter phase
2. Write `POST /api/onboarding/complete` and `GET /api/onboarding/status` in `apps/backend/src/routes/onboarding.ts`; `status` response includes `onboarding_phase` for "Both" users
3. Write `POST /api/webhooks/clerk` in `apps/backend/src/routes/webhooks/clerk.ts`:
   - Verifies Svix signature via `svix.Webhook.verify()`
   - Maps each Clerk event type to `auditActionEnum` value
   - Calls `adapter.logAuthEvent()` for sign-in, sign-out, sign-up, token-refresh
4. Integration tests: Riser complete-onboarding (happy path, missing consent, `skills_to_develop` NOT in saved profile); Lifter complete-onboarding (service_offerings rows created); "Both" Phase 1 → status shows `both_lifter_phase`; webhook handler (each of 4 deliverable event types, invalid signature rejects)

### Phase E: Onboarding Gate (Next.js Middleware)

**Order**: Middleware is independent of step components — can be built and tested before UI.

1. Write `apps/frontend/src/middleware.ts`:
   - Edge Runtime matcher excludes `/sign-in`, `/sign-up`, `/onboarding/*`, `/api/*`, `/_next/*`
   - Reads `onboardingComplete` from Clerk session claims via `auth()` (Clerk Next.js helper)
   - Redirects incomplete users to `/onboarding`
2. Integration test (Vitest + Next.js test helper): authenticated user with no claim → redirect; authenticated user with claim → pass-through; unauthenticated user → redirect to sign-in

### Phase F: Zustand Onboarding Store

**Order**: Store must exist before step components consume it.

1. Write `apps/frontend/src/stores/onboarding.store.ts`:
   - `persist` middleware with `localStorage` storage, key `onboarding_${userId}`, `skipHydration: true`
   - State: `step`, `path` (`'riser' | 'lifter' | 'both_riser_phase' | 'both_lifter_phase'`), `data` (partial per-step payloads including `resumeParsed`, `careerAmbition`, `industry`, `professionalFunction`, `accomplishments`, `certifications`, `serviceOfferings`), `clearStorage()` action
   - `partialize`: exclude no fields
2. Unit tests: `advanceStep` increments `step`; `setPath` sets path; `updateStepData` merges data; `clearStorage` removes the localStorage key; store rehydrates from stored value on `useHydrate()` call; `setPath('both_riser_phase')` transitions correctly to `'both_lifter_phase'` after Riser completion

### Phase G: Step Components (Riser Path)

**Order**: Consent step first (P1 gate). Type selection second. Riser steps in order.

1. Write `StepTransition.tsx` — wraps children in `div` with Tailwind CSS `opacity + translateX` classes; `direction` prop (`1` = forward, `-1` = backward) determines initial class
2. Write `ProgressBar.tsx` — renders "Step X of Y" using store step + path total
3. Write `ConsentStep.tsx` — RHF form, Zod schema, unchecked checkbox (FR-002); "Continue" disabled until checked
4. Write `TypeSelectionStep.tsx` — 3 radio-style buttons; sets `path` to `'riser'`, `'lifter'`, or `'both_riser_phase'` in Zustand store
5. Write `RoleCompanyStep.tsx` — current role + company text fields; resume upload zone (drag-and-drop + file picker, PDF/DOCX); on upload: calls `POST /api/onboarding/parse-resume` (new endpoint); on success: auto-fills role/company/skills with "From Resume" indicator; on failure: toast notification, manual entry continues; RHF + Zod; for "Both" Lifter phase: pre-fills from Riser profile data
6. Write `CareerGoalStep.tsx` — target role tag chips (from `SKILLS_TAXONOMY` roles constant) + free-text fallback; optional `career_ambition` free-text field with placeholder example; `target_timeline` select; RHF + Zod
7. Write `SkillsIndustryStep.tsx` — tag grid for current skills (multi-select from `SKILLS_TAXONOMY`); `industry` dropdown from curated list; `professional_function` dropdown from curated list; **no `skills_to_develop` field**
8. Write `LearningPrefsStep.tsx` — radio group (structured/conversational/hands-on) + frequency select
9. Write `SummaryStep.tsx` (Riser variant) — read-only summary; on confirm: calls `POST /api/onboarding/complete`, clears localStorage store, routes to trajectory generation loading screen (or initiates `both_lifter_phase` for "Both" users)
10. Component tests: each step renders correct fields; `SkillsIndustryStep` does NOT render `skills_to_develop` selector; resume upload shows auto-fill indicators on success; "Next" disabled until valid; back button restores store state

### Phase H: Step Components (Lifter Path — includes "Both" Lifter Phase)

**Order**: Reuses `RoleCompanyStep` above (with pre-fill for "Both" users); adds Lifter-specific steps.

1. Write `AccomplishmentsStep.tsx` — `key_achievements` textarea (max 1000 chars); `accomplishments` pre-prompted tag chips (multi-select) + free-text "Add custom" input; `certifications` pre-filled tag chips + free-text input; RHF + Zod
2. Write `ExpertiseStep.tsx` — Headless UI `Combobox multiple={true}` for expertise areas (hard cap: 5 selections; counter shown); industries (multi-select, same taxonomy as Riser); advisory functions
3. Write `ServiceOfferingsStep.tsx` — multi-offering builder: renders list of added offerings; "Add Offering" opens inline form (title required, category chip, duration, price, description, delivery format); add/remove/reorder; at least 1 offering required for Lifter submission; stores as `serviceOfferings` array in Zustand store
4. Write `AvailabilityStep.tsx` — multi-select days of week + IANA timezone combobox + max sessions/week number
5. Write `ExperienceLinkedInStep.tsx` — `years_experience` number input + `linkedin_url` text field; LinkedIn URL pattern validation (`https://linkedin.com/in/*`)
6. Write `BioStep.tsx` — `textarea`; min 100 / max 500 char validation; client-side quality indicator (character count tier + word diversity heuristic)
7. Write `SummaryStep.tsx` (Lifter variant) — read-only summary including offerings list; on submit: calls `POST /api/onboarding/complete`, clears store, redirects to verification-pending screen
8. Write `VerificationPendingScreen.tsx` — displays 24-48 hour review message; for "Both" users: banner prompts them to explore as a Riser while waiting; status badge visible in header
9. Component tests: `AccomplishmentsStep` renders all 3 sub-fields; `ServiceOfferingsStep` blocks "Next" if no offerings added; `ExpertiseStep` blocks more than 5 selections; bio step shows char count; LinkedIn URL field rejects non-LinkedIn URLs

### Phase I: Onboarding Layout + Dynamic Step Router

**Order**: Layout + router are integration glue — built last, after all step components exist.

1. Write `apps/frontend/src/app/onboarding/layout.tsx` — no AppShell; full-screen layout; renders `ProgressBar`; `StepTransition` wraps page slot
2. Write `apps/frontend/src/app/onboarding/page.tsx` — routes to correct step component based on Zustand store `step` + `path`
3. Write `apps/frontend/src/app/onboarding/[step]/page.tsx` — renders correct step component for each numbered step
4. E2E-style integration test (Vitest + React Testing Library): simulate full Riser flow (consent → type → role → goal → skills → prefs → summary → confirm); verify final store state cleared + redirect

---

## Key Decisions (cross-reference research.md)

| Area | Decision | Reference |
|------|----------|-----------|
| Multi-step form state | Zustand slice + React Hook Form per step | research.md § Decision 1 |
| Persistence | Zustand `persist` + localStorage, keyed by user ID | research.md § Decision 2 |
| Step transition animation | CSS `opacity + translateX` via Tailwind 4 | research.md § Decision 3 |
| Auth event audit logging | Clerk webhooks (Svix) + ClerkAuthAdapter fallback | research.md § Decision 4 |
| LearningPreferences/AvailabilityPreferences | Separate 1:1 tables (same pattern as `verification_status`) | research.md § Decision 5 |
| Onboarding gate | Next.js `middleware.ts` (Edge Runtime) + Clerk session claim | research.md § Decision 6 |
| Multi-select components | Headless UI `Combobox multiple={true}` + `@headlessui/tailwindcss` | research.md § Decision 7 |

---

## Test Strategy

All tests follow TDD (Red-Green-Refactor per Constitution Principle XIV).

| Layer | Tool | Coverage Target |
|-------|------|-----------------|
| Backend unit (onboarding service, webhook handler) | Vitest | ≥80% line |
| Frontend unit (Zustand store, step validation logic) | Vitest | ≥70% non-UI logic |
| Component (each step renders + validates correctly) | Vitest + React Testing Library | All step happy paths + validation errors |
| DB integration (new tables, enum extension) | Vitest + testcontainers | All new columns + FK constraints |
| API integration (complete-onboarding, webhook) | Vitest + supertest | Happy path, missing consent, invalid signature |
| Middleware integration (onboarding gate) | Vitest + Next.js test helper | Redirect/pass-through cases |

---

## Definition of Done

**DB + Schema**
- [ ] `learning_preferences`, `availability_preferences`, and `service_offerings` tables exist with correct FK constraints on fresh migration
- [ ] `profiles` table has `industry`, `professional_function`, `career_ambition`, `resume_parsed`, `key_achievements`, `certifications` columns; `skills_to_develop` is NOT populated by onboarding service
- [ ] `audit_logs` `action` enum includes all 5 auth event types
- [ ] `service_offerings` table supports multiple rows per Lifter (integration test inserts 2 rows for same lifter_id)

**Auth + Compliance**
- [ ] `POST /api/onboarding/complete` rejects if no consent record exists for the user
- [ ] `POST /api/webhooks/clerk` rejects with 400 on invalid Svix signature
- [ ] All 5 auth event types produce audit records containing only permitted fields
- [ ] No PII in audit log records beyond `user_id` (schema-level assertion test passes)

**Riser Flow**
- [ ] Riser Screen A: resume upload auto-fills role/company/skills on success; fallback toast on failure; LinkedIn pre-fill works
- [ ] Riser Screen B: career_ambition optional field saved to profile; target_role and timeline saved
- [ ] Riser Screen C: `skills_to_develop` selector NOT present; industry and professional_function saved to profile
- [ ] Riser flow (consent → summary → confirm) routes to trajectory generation loading screen; profile data saved

**Lifter Flow**
- [ ] Lifter Accomplishments step saves key_achievements, accomplishment tags, certifications
- [ ] Service Offerings step: at least 1 offering required; multiple offerings saved as separate `service_offerings` rows
- [ ] Expertise areas hard cap at 5 enforced client-side and backend-side
- [ ] Lifter flow creates pending verification record + shows Verification Pending screen

**"Both" Flow**
- [ ] "Both" user completes full Riser flow → automatically routes to Lifter flow with role/company pre-filled
- [ ] `onboarding_phase` transitions correctly: `both_riser_phase` → `both_lifter_phase` → complete
- [ ] "Both" user closes app between phases; on return resumes at correct Lifter phase step

**Cross-Cutting**
- [ ] Browser close and reopen mid-flow returns user to exact step with all data intact
- [ ] Back button on every step restores previous step data
- [ ] Onboarding gate (`middleware.ts`) redirects incomplete users; passes completed users
- [ ] All tests pass with ≥80% backend / ≥70% frontend coverage
- [ ] No direct Clerk SDK imports outside `libs/auth` (CI lint check passes)
