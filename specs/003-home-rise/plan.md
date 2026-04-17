# Implementation Plan: Home Dashboard and Rise (Trajectory) Page

**Branch**: `spec-kit/v2` | **Date**: 2026-04-17 | **Spec**: [spec.md](./spec.md)  
**Input**: Feature specification from `/specs/003-home-rise/spec.md`

---

## Summary

Deliver the Home Dashboard (`/home`) and Rise/Trajectory page (`/rise`) for all three user types on the LYFTRR platform. This sprint introduces 5 new DB tables (`career_trajectories`, `trajectory_milestones`, `legacy_trajectories`, `legacy_milestones`, `activity_feed`), extends the `profiles` table with XP, streak, and Lifter stats columns, and adds 3 new constants files (`skills.ts`, `xp-levels.ts`, `session-value.ts`). The backend exposes two new aggregated API endpoints (`GET /api/home`, `GET /api/rise`) rendered server-side via React Server Components. Client-side Zustand state manages the Dual user view toggle without a page reload. All trajectory and seed data is static in Sprint 3; Gemini AI trajectory generation is deferred to Sprint 6.

---

## Technical Context

**Language/Version**: TypeScript 5.x (frontend + backend + libs)

**Sprint 1 + 2 dependencies (unchanged)**:
- Frontend: Next.js (App Router), React 19, Tailwind 4, Zustand, React Query
- Backend: Express 4.x, pino + pino-http, rate-limiter-flexible
- DB/ORM: PostgreSQL 16, Drizzle ORM, drizzle-kit
- Shared: Zod 3.x, NX workspace
- Auth: Clerk SDK (behind `libs/auth/adapter.ts`)

**New dependencies (Sprint 3 additions)**:
- `@next/bundle-analyzer` (devDependency only — not bundled in production, does not count toward the 500KB page weight budget). Install: `npm install --save-dev @next/bundle-analyzer`.
- All other new functionality is implemented using existing dependencies. Sprint 3 intentionally avoids adding production npm packages to stay within the 500KB page weight budget (Constitution Principle IV, SC-004).

**New constants libraries** (new files, no npm installs):
- `libs/constants/src/skills.ts` — SKILLS taxonomy keyed map
- `libs/constants/src/xp-levels.ts` — XP_LEVELS array + getLevelForXp()
- `libs/constants/src/session-value.ts` — SESSION_VALUE_INR = 1500

**Storage**:
- PostgreSQL (primary) — 5 new tables + `profiles` extended
- No Redis usage in Sprint 3 beyond Sprint 1 rate-limiting

**Testing**: Vitest (unit + integration), React Testing Library (component), testcontainers (DB integration), Lighthouse CI (≥95 score)

**Target Platform**: Same as Sprint 1/2 — Cloud Run (backend), Vercel/VM (frontend), Cloud SQL (DB)

**Performance Goals**:
- LCP ≤ 2.5s on simulated 4G India for `/home` (SC-003)
- Page weight ≤ 500KB initial bundle (SC-004)
- Lighthouse ≥ 95 on `/home` and `/rise` (SC-002, Constitution XIV)

**Constraints**:
- No new npm packages (page weight budget)
- Skills MUST be resolved via `SKILLS[key].label` — no inline skill strings in components (FR-025, SC-007)
- Design tokens MUST be used — no hardcoded hex/px in component code (SC-008, Constitution VI)
- RSC for initial page render (Decision 2); Zustand for toggle state only
- `GET /api/home` and `GET /api/rise` require auth (Clerk) — 401 if unauthenticated
- No `process.env` access outside `config.ts` modules (Constitution XIII)

---

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Impact Over Revenue | ✅ Pass | "Value unlocked today", "Value Created", "Lives Impacted" — terminology guide followed throughout. "Join" button language is neutral. |
| II. AI Enhances, Never Replaces | ✅ Pass | No AI calls in Sprint 3. Trajectory data is seeded. Gemini deferred to Sprint 6. |
| III. Three User Types | ✅ Pass | All 6 user stories cover Riser, Lifter, Dual. Discriminated union response types (Decision 7) enforce all three states at compile time. |
| IV. Mobile-First, India-Optimised | ✅ Pass | SC-003 (LCP ≤ 2.5s), SC-004 (≤500KB), SC-009 (mobile layout), FR-006 (sidebar hidden + stats above content on mobile). No new npm packages preserves bundle budget. |
| V. Config-Driven Navigation | ✅ Pass | No nav config changes. `/home` and `/rise` routes are added to the existing `nav.config.ts` entries (already stubbed in Sprint 1). |
| VI. Global Design Tokens | ✅ Pass | SC-008 and FR requirements use token names. CSS Flexbox timeline (Decision 4) uses only Tailwind tokens. No new raw values introduced. |
| VII. Data Integrity via PostgreSQL + ORM | ✅ Pass | 5 new tables via Drizzle schema in `trajectories.ts` and `activity-feed.ts`. No raw DML. `getLevelForXp()` computes level — no derived column in DB. |
| VIII. Compliance-First | ✅ Pass | `activity_feed.description` MUST NOT contain PII (enforced at app layer + test). No new PII fields added. `onDelete: cascade` on all new FKs satisfies right to erasure. |
| IX. Graceful Degradation | ✅ Pass | TRAJECTORY_NOT_FOUND (404) is handled by frontend with "Your trajectory is being generated" placeholder (FR edge case). Next.js `error.tsx` boundaries on `/home` and `/rise` catch unexpected API failures and render retry CTAs — never blank screens. |
| X. Shared Type Contracts | ✅ Pass | `HomeResponse`, `RiseResponse`, and all sub-types defined in contracts/ → must be added to `libs/types/src/index.ts`. Frontend consumes same types. No type duplication. |
| XI. Background Job Design | ✅ Pass | No BullMQ jobs introduced in Sprint 3. |
| XII. Rate Limiting | ✅ Pass | `GET /api/home` and `GET /api/rise` are general API endpoints covered by Sprint 1 rate-limit middleware (100 req/min per authenticated user). |
| XIII. Clean Code / Shallow Nesting | ✅ Pass | Service functions (`buildRiserHomeData`, `buildLifterHomeData`, `buildCareerTrajectory`) each do one thing. Max 30 lines enforced. `getLevelForXp()` is a pure function under 5 lines. |
| XIV. TDD (NON-NEGOTIABLE) | ✅ Pass | All backend services, API routes, and frontend utility functions have failing tests written first. Component tests cover all 6 user stories. |

**Post-Design Re-check**: All gates pass. No complexity tracking entries required.

---

## Project Structure

### Documentation (this feature)

```text
specs/003-home-rise/
├── plan.md              # This file
├── research.md          # Phase 0: 7 technology decisions
├── data-model.md        # Phase 1: 5 new tables + profiles extension + constants
├── quickstart.md        # Phase 1: dev setup + test scenarios
├── contracts/
│   ├── home-api.ts      # GET /api/home discriminated union response types
│   └── rise-api.ts      # GET /api/rise discriminated union response types
├── clarifications.md    # 3 Q&As from speckit-clarify
├── checklists/
│   └── requirements.md  # Specification quality checklist (all pass)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code Changes (Sprint 3 additions)

```text
libs/
├── constants/
│   └── src/
│       ├── skills.ts              # SKILLS keyed map + SkillKey type [NEW]
│       ├── xp-levels.ts           # XP_LEVELS array + getLevelForXp() [NEW]
│       └── session-value.ts       # SESSION_VALUE_INR = 1500 [NEW]
└── types/
    └── src/
        └── index.ts               # Extended: HomeResponse, RiseResponse + all sub-types [EXTENDED]

apps/
├── backend/
│   └── src/
│       ├── db/
│       │   └── schema/
│       │       ├── trajectories.ts    # career_trajectories, trajectory_milestones,
│       │       │                      # legacy_trajectories, legacy_milestones [NEW]
│       │       ├── activity-feed.ts   # activity_feed table + enum [NEW]
│       │       └── profiles.ts        # Extended: XP, streak, Lifter stats columns [EXTENDED]
│       ├── routes/
│       │   ├── home.ts                # GET /api/home [NEW]
│       │   └── rise.ts                # GET /api/rise [NEW]
│       ├── services/
│       │   ├── home.service.ts        # buildHomeData(userId, userType) [NEW]
│       │   └── rise.service.ts        # buildRiseData(userId, userType) [NEW]
│       └── db/
│           └── seed/
│               └── sprint3.ts         # Seeds 3 test users with full trajectory data [NEW]
│
└── frontend/
    └── src/
        ├── app/
        │   └── (protected)/
        │       ├── home/
        │       │   ├── page.tsx           # RSC: fetches GET /api/home, passes to widgets [NEW]
        │       │   └── error.tsx          # Next.js error boundary: retry CTA on API failure [NEW]
        │       └── rise/
        │           ├── page.tsx           # RSC: fetches GET /api/rise, passes to sections [NEW]
        │           └── error.tsx          # Next.js error boundary: retry CTA on API failure [NEW]
        ├── stores/
        │   └── view-toggle.store.ts       # Zustand: Dual toggle state (growth/impact) [NEW]
        └── components/
            ├── home/
            │   ├── ProgressCard.tsx       # XP bar, level, streak (Riser/Dual) [NEW]
            │   ├── RoiWidget.tsx          # "Value unlocked today" (Riser/Dual growth) [NEW]
            │   ├── ImpactWidget.tsx       # Lives Impacted, Value Created (Lifter/Dual impact) [NEW]
            │   ├── StreakWidget.tsx        # Current streak, longest streak (Riser/Dual) [NEW]
            │   ├── PriorityActions.tsx    # 3 static action cards (all users) [NEW]
            │   ├── DualViewToggle.tsx     # "My Growth / My Impact" toggle (Dual only) [NEW]
            │   └── sidebar/
            │       ├── QuickStats.tsx     # Stats panel (desktop) [NEW]
            │       ├── UpcomingSession.tsx # Session card + Join button [NEW]
            │       ├── ActivityFeed.tsx   # Last 5 events [NEW]
            │       └── MobileStatsStrip.tsx # Stats above content on mobile [NEW]
            └── rise/
                ├── TrajectoryTimeline.tsx # CSS Flexbox milestone timeline [NEW]
                ├── MilestoneCard.tsx      # Individual milestone (locked/unlocked) [NEW]
                ├── SkillsGap.tsx          # Have/Need tag lists [NEW]
                ├── LegacyProgress.tsx     # Impact goal progress bar + count [NEW]
                ├── LegacyMilestones.tsx   # Legacy milestone list [NEW]
                └── RiseToggle.tsx         # Career/Legacy toggle (Dual only) [NEW]
```

---

## Complexity Tracking

No constitution violations. No complexity entries required.

---

## Implementation Phases

### Phase A: Constants + DB Schema

**Order**: Constants must exist before any component or service references skill keys. DB migration must run before seeding or integration tests.

1. Create `libs/constants/src/skills.ts` — `SKILLS` keyed map (18+ skills, categories)
2. Create `libs/constants/src/xp-levels.ts` — `XP_LEVELS` array + `getLevelForXp()` pure function
3. Create `libs/constants/src/session-value.ts` — `SESSION_VALUE_INR = 1500`
4. Export all three from `libs/constants/src/index.ts`
5. Add new columns to `profiles` schema in `apps/backend/src/db/schema/profiles.ts`
6. Create `apps/backend/src/db/schema/trajectories.ts` — all 4 trajectory tables
7. Create `apps/backend/src/db/schema/activity-feed.ts` — `activity_feed` table + enum
8. Run `drizzle-kit generate` to produce migration SQL
9. Integration test: apply migration on clean DB; verify all new columns and tables exist with correct constraints

### Phase B: Shared Types Extension

**Order**: `libs/types` must be updated before backend services or frontend pages consume the new types.

1. Add Zod schemas and TypeScript types for all contracts in `home-api.ts` to `libs/types/src/index.ts`:
   - `HomeResponseSchema`, `RiserHomeDataSchema`, `LifterHomeDataSchema`, `DualHomeDataSchema`
   - `UpcomingSessionDataSchema`, `ActivityFeedItemDataSchema`, `QuickStatsDataSchema`
   - `XpProgressDataSchema`, `RoiTodayDataSchema`, `StreakDataSchema`, `LifterImpactDataSchema`
2. Add Zod schemas for all contracts in `rise-api.ts`:
   - `RiseResponseSchema`, `RiserRiseDataSchema`, `LifterRiseDataSchema`, `DualRiseDataSchema`
   - `TrajectoryMilestoneDataSchema`, `SkillsGapDataSchema`, `CareerTrajectoryDataSchema`
   - `LegacyMilestoneDataSchema`, `LegacyTrajectoryDataSchema`
3. Unit tests: each Zod schema parses valid fixtures and rejects invalid payloads

### Phase C: Backend Services

**Order**: Services depend on DB schema (Phase A) and shared types (Phase B).

1. Write `apps/backend/src/services/home.service.ts`:
   - `buildRiserHomeData(db, userId)` — loads profile, computes daily ROI from sessions, fetches activity feed, upcoming session
   - `buildLifterHomeData(db, userId)` — loads Lifter stats from profile, upcoming sessions, activity feed
   - `buildDualHomeData(db, userId)` — loads both Riser and Lifter panel data
   - `buildHomeData(db, userId, userType)` — dispatcher calling the correct builder
2. Write `apps/backend/src/services/rise.service.ts`:
   - `buildCareerTrajectoryData(db, userId)` — loads `career_trajectories` + milestones + skills gap
   - `buildLegacyTrajectoryData(db, userId)` — loads `legacy_trajectories` + legacy milestones
   - `buildRiseData(db, userId, userType)` — dispatcher
3. Unit tests: each service function returns correctly shaped data for seeded fixtures; `TRAJECTORY_NOT_FOUND` error thrown correctly when no trajectory row exists

### Phase D: Backend Routes

**Order**: Routes depend on services (Phase C).

1. Write `apps/backend/src/routes/home.ts`:
   - `GET /api/home` — requires auth, calls `buildHomeData`, validates response with Zod, returns JSON
   - Rate limit: general API tier (Sprint 1 middleware handles this)
   - Structured log: request ID, user ID, duration, status (no PII)
2. Write `apps/backend/src/routes/rise.ts`:
   - `GET /api/rise` — requires auth, calls `buildRiseData`, returns JSON; 404 on TRAJECTORY_NOT_FOUND
3. Integration tests:
   - `GET /api/home`: authenticated Riser → correct Riser shape; Lifter → correct Lifter shape; Dual → both panels; unauthenticated → 401
   - `GET /api/rise`: Riser → career trajectory; Lifter → legacy; Dual → both; user with no trajectory → 404

### Phase E: Seed Data

**Order**: Seeding requires Phase A migration to be applied.

1. Write `apps/backend/src/db/seed/sprint3.ts`:
   - Seeds 3 test users (Priya/Riser, Arjun/Lifter, Ritu/Dual) via existing Sprint 2 seed or extending it
   - Seeds `profiles` extended columns (XP, streak, Lifter stats, current_skills)
   - Seeds `career_trajectories` + 5 `trajectory_milestones` for Priya and Ritu
   - Seeds `legacy_trajectories` + 4 `legacy_milestones` for Arjun and Ritu
   - Seeds 5 `activity_feed` rows per user
   - Seeds upcoming session record in `sessions` for Priya (2 hours from seed time)
2. Integration test: seed runs idempotently (running twice produces the same state, no duplicate rows)

### Phase F: Frontend Stores

**Order**: Zustand store must exist before Dual toggle components use it.

1. Write `apps/frontend/src/stores/view-toggle.store.ts`:
   - State: `activeView: 'growth' | 'impact'` (Home) and `activeRiseView: 'career' | 'legacy'` (Rise)
   - Actions: `setActiveView()`, `setActiveRiseView()`
   - No `persist` — toggle state is session-only (FR-023)
2. Unit tests: `setActiveView` updates `activeView`; default is `'growth'`; `setActiveRiseView` works independently

### Phase G: Frontend — Home Dashboard

**Order**: Components depend on store (Phase F) and types (Phase B).

1. Write `MobileStatsStrip.tsx` — renders `QuickStatsData` as a horizontal strip; visible only at `< 1024px`
2. Write `ProgressCard.tsx` — receives `XpProgressData`; renders level name, XP bar (`currentXp / nextLevelThreshold` ratio), streak flame icon
3. Write `RoiWidget.tsx` — receives `RoiTodayData`; renders "Value unlocked today: ₹X,XXX"; uses `SESSION_VALUE_INR` constant for display note
4. Write `ImpactWidget.tsx` — receives `LifterImpactData`; renders Lives Impacted, Value Created (total + month), return rate %, Legacy Score
5. Write `StreakWidget.tsx` — receives `StreakData`; renders current streak, longest streak, last active date
6. Write `PriorityActions.tsx` — renders 3 static action cards (hardcoded stub content in this component only — no constant needed as they are one-off static stubs)
7. Write `DualViewToggle.tsx` — "My Growth / My Impact" tab buttons; reads/sets store `activeView`
8. Write sidebar: `QuickStats.tsx`, `UpcomingSession.tsx` (with empty state), `ActivityFeed.tsx`
9. Write `apps/frontend/src/app/(protected)/home/page.tsx` — async RSC; calls `GET /api/home` server-side; conditionally renders Riser/Lifter/Dual layout
10. Component tests (React Testing Library):
    - `ProgressCard` renders correct level + XP ratio for seed data
    - `RoiWidget` renders ₹3,000 for 2 sessions
    - `ImpactWidget` renders Lives Impacted and Value Created
    - `DualViewToggle` switches panel on click
    - `UpcomingSession` renders empty state when `null`
    - `MobileStatsStrip` visible at 375px, `QuickStats` visible at 1024px

### Phase H: Frontend — Rise Page

**Order**: Depends on types (Phase B) and store (Phase F).

1. Write `MilestoneCard.tsx` — receives `TrajectoryMilestoneData`; renders name, description, completion % ring, locked/unlocked badge (uses design tokens, no hardcoded colours)
2. Write `TrajectoryTimeline.tsx` — receives `CareerTrajectoryData`; renders CSS Flexbox column with connecting pseudo-element line; maps milestones to `MilestoneCard`; renders progress summary + ROI display
3. Write `SkillsGap.tsx` — receives `SkillsGapData`; maps `have` and `need` arrays to tag components; resolves display label via `SKILLS[key].label` — no inline skill strings
4. Write `LegacyProgress.tsx` — receives `LegacyTrajectoryData`; renders impact goal label, `X of Y Risers helped` counter, progress bar, Value Created stats
5. Write `LegacyMilestones.tsx` — renders list of `LegacyMilestoneData` items with completed/pending state
6. Write `RiseToggle.tsx` — "Career Trajectory / Legacy Trajectory" tab buttons; reads/sets store `activeRiseView`
7. Write `apps/frontend/src/app/(protected)/rise/page.tsx` — async RSC; calls `GET /api/rise`; renders Riser/Lifter/Dual layout; handles 404 with placeholder
8. Component tests:
    - `MilestoneCard` shows locked state correctly
    - `TrajectoryTimeline` renders "2 of 5 milestones completed" for seed data
    - `SkillsGap` renders tags and NO hardcoded skill strings (grep test)
    - `LegacyProgress` renders "47 of 100 Risers helped"
    - `RiseToggle` switches view; Riser sees Career Trajectory only (no toggle)

### Phase I: Performance + Accessibility Validation

**Order**: Run after Phase G and H are complete.

1. Run Lighthouse CI against `/home` and `/rise` in CI environment → assert ≥ 95 score
2. Run axe-core accessibility checks via `@axe-core/react` in test suite → assert no WCAG 2.1 AA violations
3. Verify page bundle size with `next build && npx @next/bundle-analyzer` (devDependency — install via `npm install --save-dev @next/bundle-analyzer`; does not count toward the 500KB page weight budget) → assert initial JS bundle ≤ 500KB
4. Manual test at 375px viewport: sidebar hidden, `MobileStatsStrip` visible, no horizontal overflow

---

## Key Decisions (cross-reference research.md)

| Area | Decision | Reference |
|------|----------|-----------|
| API granularity | Single aggregated endpoint per page (`GET /api/home`, `GET /api/rise`) | research.md § Decision 1 |
| Rendering strategy | RSC for initial render; Zustand for Dual toggle state | research.md § Decision 2 |
| Skills taxonomy | Keyed map `SKILLS: Record<string, SkillMeta>` in `libs/constants/skills.ts` | research.md § Decision 3 |
| Timeline visualisation | CSS Flexbox with pseudo-element connecting line | research.md § Decision 4 |
| XP level computation | `getLevelForXp(xp)` pure function from `libs/constants/xp-levels.ts` | research.md § Decision 5 |
| Session value constant | `SESSION_VALUE_INR = 1500` in `libs/constants/session-value.ts` | research.md § Decision 6 |
| Response type shape | Discriminated union: `RiserHomeData | LifterHomeData | DualHomeData` | research.md § Decision 7 |

---

## Test Strategy

All tests follow TDD (Red-Green-Refactor per Constitution Principle XIV).

| Layer | Tool | Coverage Target |
|-------|------|-----------------|
| Backend unit (home service, rise service, getLevelForXp) | Vitest | ≥ 80% line |
| Frontend unit (view-toggle store, skills gap computation) | Vitest | ≥ 70% non-UI logic |
| Component (all widget + page components) | Vitest + React Testing Library | All 6 user story scenarios |
| DB integration (new tables, migration, seed idempotency) | Vitest + testcontainers | All new columns + FKs |
| API integration (GET /api/home, GET /api/rise) | Vitest + supertest | All user types, 401, 404 |
| Performance / Accessibility | Lighthouse CI + axe-core | Lighthouse ≥ 95, no WCAG AA violations |

---

## Definition of Done

- [ ] `career_trajectories`, `trajectory_milestones`, `legacy_trajectories`, `legacy_milestones`, `activity_feed` tables exist with correct FK constraints after migration
- [ ] `profiles` table has all new columns (XP, streak, Lifter stats, current_skills)
- [ ] `libs/constants/skills.ts` exports `SKILLS` keyed map; `SkillKey` type enforces valid keys
- [ ] `GET /api/home` returns correct discriminated shape for all three user types; 401 if unauthenticated
- [ ] `GET /api/rise` returns career trajectory for Riser, legacy for Lifter, both for Dual; 404 if no trajectory
- [ ] Home Dashboard renders correctly at 1280px and 375px for all three user types (no blank screens)
- [ ] Rise page renders correctly for all three user types; Dual toggle works without page reload
- [ ] Mobile: `MobileStatsStrip` visible at < 1024px; `QuickStats` sidebar visible at ≥ 1024px
- [ ] `SkillsGap` component uses only `SKILLS[key].label` for display — no hardcoded strings (grep confirms)
- [ ] All visual tokens use Tailwind design tokens — no hardcoded hex or pixel values in component files
- [ ] Seed script runs idempotently; 3 test users have correct seeded data
- [ ] Lighthouse ≥ 95 on `/home` and `/rise`
- [ ] Test coverage ≥ 80% backend / ≥ 70% frontend
- [ ] No `process.env` access outside `config.ts` files
