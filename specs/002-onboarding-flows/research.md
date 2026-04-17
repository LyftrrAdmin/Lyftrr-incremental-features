# Research: Onboarding Flows

**Branch**: `002-onboarding-flows` | **Date**: 2026-04-17

---

## Decision 1: Multi-Step Form State Management

**Decision**: Zustand slice for cross-step state + React Hook Form (RHF) per individual step.

**Rationale**: RHF handles per-step field validation with Zod resolvers cleanly (inline,
on-blur), while Zustand is the single source of truth for the full onboarding payload
across all 7–9 screens. When a step's RHF form is valid and the user advances, the
completed step data is committed to Zustand. This avoids validating fields from steps
the user hasn't reached yet. Zustand's subscription model prevents unnecessary re-renders
across the step tree.

**Alternatives considered**:
- Plain React context + useReducer: no devtools, uncontrolled re-renders on every update.
- Single large RHF across all steps: conditional fields across paths (Riser/Lifter/Dual) become hard to manage; validation fires on non-active step fields.
- Redux Toolkit: overkill for a single onboarding flow; adds boilerplate with no benefit.

---

## Decision 2: Onboarding State Persistence

**Decision**: Zustand `persist` middleware with `localStorage` storage backend; `skipHydration: true` for SSR safety; keyed by authenticated user ID.

**Rationale**: Zustand's built-in persist middleware handles JSON serialization, rehydration, and partial state exclusion (`partialize`) with zero extra setup. `skipHydration: true` prevents Next.js SSR hydration mismatches. Keying the store by user ID prevents state bleed between users on shared devices. On onboarding completion, `clearStorage()` purges the persisted state.

**Alternatives considered**:
- Manual localStorage calls: error-prone serialization; no automatic rehydration.
- sessionStorage: does not survive tab close — violates FR-009 (persist across browser close).
- Server-side draft storage (backend DB): adds a round-trip per step; localStorage is sufficient for form-draft data under 5KB.

---

## Decision 3: Step Transition Animation

**Decision**: CSS transitions (opacity + translateX) via Tailwind 4 utility classes, with a lightweight `<StepTransition>` wrapper component that toggles visibility classes. No Framer Motion dependency.

**Rationale**: For simple directional slide animations between form steps, native CSS transitions are 50KB lighter than Framer Motion and are GPU-accelerated by default. Framer Motion's `AnimatePresence` has documented exit-animation issues with Next.js App Router route changes; since onboarding steps render within the same component tree (not separate routes), CSS transitions are simpler and safer. A `direction` prop (`1` = forward, `-1` = backward) drives the initial/exit transform.

**Alternatives considered**:
- Framer Motion AnimatePresence: appropriate for complex gesture-driven UX; overkill for step slides; App Router compatibility caveats.
- react-spring: heavier bundle; more complex API for this use case.
- No animation (instant switch): acceptable fallback if CSS transitions are insufficient, but degrades perceived quality.

---

## Decision 4: Auth Event Audit Logging

**Decision**: Clerk webhooks (delivered via Svix) to a backend handler `POST /api/webhooks/clerk`; the handler verifies the Svix signature, maps event types to `auditActionEnum`, and writes to `audit_logs` using the existing Drizzle schema.

**Rationale**: Clerk's native webhook mechanism delivers server-to-server events (sign_up, sign_in, sign_out, session created/revoked) with Svix-signed payloads and automatic retries. The `svix` npm package provides one-line signature verification. Auth failure events (invalid token) are caught at the ClerkAuthAdapter layer (in `libs/auth`) and written directly by the adapter rather than via webhook. This hybrid covers all five required event types.

**Alternatives considered**:
- Frontend-side logging (Clerk's `useAuth` hooks): not auditable — client can be bypassed; logs are not immutable.
- Polling Clerk Admin API: wasteful; push-based webhooks are the correct pattern.
- Inngest / event bus: adds infrastructure dependency; direct DB writes are simpler for this volume.

---

## Decision 5: LearningPreferences and AvailabilityPreferences Schema

**Decision**: Two separate 1:1 Drizzle tables: `learning_preferences` (Riser + Dual) and `availability_preferences` (Lifter + Dual), each with a `user_id` FK and unique constraint.

**Rationale**: Separate tables follow the same pattern as `verification_status` in Sprint 1 — concerns are isolated, columns are typed (not jsonb), and Drizzle's relational queries let them be joined cleanly. Preference queries (e.g., "find Risers preferring conversational sessions") remain efficient and indexed. Avoids bloating the `profiles` table with ~10 new nullable columns, and allows the two preference domains to evolve independently.

**Alternatives considered**:
- New columns on `profiles`: couples unrelated concerns; profiles table is already broad.
- `jsonb` column on `profiles`: flexible but denormalized; JSON path queries are slower and not type-safe in Drizzle.
- Single combined preferences table: `is_applicable` flags create awkward null-heavy rows for single-type users.

---

## Decision 6: Onboarding Gate

**Decision**: Next.js `middleware.ts` on the Edge Runtime with a `matcher` config that intercepts all routes except `/sign-in`, `/sign-up`, `/onboarding/*`, and `/api/*`. The middleware reads the user's `onboarding_complete` claim (stored as a Clerk session custom claim) and redirects incomplete users to `/onboarding`.

**Rationale**: Middleware runs before any page renders — no content flash, no client-side redirect delay. A central gate prevents circumvention via direct URL navigation (FR-005). The Clerk `onboardingComplete` custom session claim is set server-side when onboarding completes, survives page refreshes, and is available in the Edge Runtime without a DB query on every request.

**Alternatives considered**:
- Page-level `redirect()` in each page: scattered logic, easy to miss; incomplete users see page flash before redirect.
- Root layout check: renders the layout first, then redirects — visible flash.
- Cookie-based flag: works but requires managing cookie lifecycle separately from Clerk; session claims are more reliable.

---

## Decision 7: Skills and Expertise Multi-Select

**Decision**: Headless UI `Combobox` with `multiple={true}`, styled with Tailwind 4 tokens and the `@headlessui/tailwindcss` plugin for state-based modifiers (`ui-selected:`, `ui-active:`).

**Rationale**: Headless UI's Combobox natively supports multi-select (pass an array to `value`; `onChange` returns the updated array on add/remove), is fully ARIA-compliant, and is designed for use with Tailwind. The `@headlessui/tailwindcss` plugin enables conditional styling without JavaScript — selected items render with `bg-accent-cyan/20 text-accent-cyan` via utility classes. Zero extra runtime dependency beyond what LYFTRR already uses.

**Alternatives considered**:
- `react-select`: popular but ~30KB; difficult to theme with Tailwind 4; className overrides are fragile.
- Native `<select multiple>`: no search/filter, no token-based badge display; poor mobile UX.
- Radix UI Select: better for single-select; multi-select is more complex to build on Radix.
