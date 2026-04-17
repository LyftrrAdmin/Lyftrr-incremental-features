# Tasks: Home Dashboard and Rise (Trajectory) Page

**Input**: Design documents from `/specs/003-home-rise/`
**Prerequisites**: plan.md ✅ | spec.md ✅ | research.md ✅ | data-model.md ✅ | contracts/ ✅ | quickstart.md ✅

**Tests**: MANDATORY per Constitution Principle XIV (TDD Non-Negotiable). All tests written first and must fail before implementation begins.

**Organization**: Tasks grouped by user story. Each story is independently testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no blocking dependencies)
- **[Story]**: User story label (US1–US6)
- Exact file paths included in all descriptions

---

## Phase 1: Setup (Constants + Schema Files)

**Purpose**: Create the three new constants files and DB schema files. No user story work begins until these exist.

- [ ] T001 Create `libs/constants/src/skills.ts` — export `SKILLS: Record<string, SkillMeta>` keyed map (18+ skills with label + category) and `SkillKey` type
- [ ] T002 [P] Create `libs/constants/src/xp-levels.ts` — export `XP_LEVELS: XPLevel[]` array (Starter→Legend) and `getLevelForXp(xp: number): XPLevel` pure function
- [ ] T003 [P] Create `libs/constants/src/session-value.ts` — export `SESSION_VALUE_INR = 1500`
- [ ] T004 Re-export `SKILLS`, `XP_LEVELS`, `getLevelForXp`, `SESSION_VALUE_INR` from `libs/constants/src/index.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: DB schema, shared types, backend services, routes, and seed data. ALL must complete before any user story frontend work begins.

**⚠️ CRITICAL**: No user story implementation can begin until this phase is complete.

### Failing Tests First (write before any implementation)

- [ ] T005 [P] Write failing unit tests for `getLevelForXp()` (Starter/Explorer/Legend boundary cases, XP=0, XP=25000) in `libs/constants/src/__tests__/xp-levels.test.ts`
- [ ] T006 [P] Write failing Zod parse tests for `HomeResponseSchema` (Riser/Lifter/Dual valid fixtures, missing required fields, wrong userType) in `libs/types/src/__tests__/home-schemas.test.ts`
- [ ] T007 [P] Write failing Zod parse tests for `RiseResponseSchema` (all three userType shapes, TRAJECTORY_NOT_FOUND 404 shape) in `libs/types/src/__tests__/rise-schemas.test.ts`
- [ ] T008 [P] Write failing DB migration integration test (all 5 new tables exist, profiles has new columns, FK constraints hold) in `apps/backend/src/db/__tests__/sprint3-migration.test.ts`
- [ ] T009 [P] Write failing unit tests for `home.service.ts` (buildRiserHomeData returns correct shape, buildLifterHomeData returns impact data, buildDualHomeData returns both panels, missing profile throws; assert activityFeed descriptions contain no email-pattern PII — regex `/\S+@\S+/` must not match any description string) in `apps/backend/src/services/__tests__/home.service.test.ts`
- [ ] T010 [P] Write failing unit tests for `rise.service.ts` (buildCareerTrajectoryData returns milestones + skillsGap, buildLegacyTrajectoryData returns impact count, no trajectory row throws TRAJECTORY_NOT_FOUND) in `apps/backend/src/services/__tests__/rise.service.test.ts`
- [ ] T011 [P] Write failing integration tests for `GET /api/home` (Riser shape, Lifter shape, Dual shape, 401 when unauthenticated) in `apps/backend/src/routes/__tests__/home.test.ts`
- [ ] T012 [P] Write failing integration tests for `GET /api/rise` (Riser shape, Lifter shape, Dual shape, 404 when no trajectory, 401) in `apps/backend/src/routes/__tests__/rise.test.ts`
- [ ] T013 Write failing idempotency test for seed script (run twice → same row counts, no duplicate UUIDs) in `apps/backend/src/db/seed/__tests__/sprint3-seed.test.ts`

### Schema Implementation

- [ ] T014 Extend `apps/backend/src/db/schema/profiles.ts` — add columns: `current_skills` (jsonb default []), `current_xp` (integer default 0), `streak_days` (integer default 0), `longest_streak` (integer default 0), `last_active_at` (timestamp nullable), `match_quality_avg_pct` (real default 0), `lives_impacted` (integer default 0), `value_created_total` (numeric default 0), `value_created_month` (numeric default 0), `return_rate_pct` (real default 0), `legacy_score` (integer default 0)
- [ ] T015 [P] Create `apps/backend/src/db/schema/trajectories.ts` — define `careerTrajectories` table (id, user_id unique FK→users, current_role, goal_role, estimated_months, projected_lpa_uplift, goal_skills jsonb, timestamps) and `trajectoryMilestones` table (id, trajectory_id FK, name, description, completion_pct, is_unlocked, order_index, created_at); unique index on (trajectory_id, order_index)
- [ ] T016 [P] Create `apps/backend/src/db/schema/activity-feed.ts` — define `activityEventTypeEnum` ('session_completed', 'badge_earned', 'milestone_reached', 'level_up', 'streak_milestone') and `activityFeed` table (id, user_id FK→users with cascade, event_type, description, created_at); index on (user_id, created_at DESC)
- [ ] T017 Add `legacyTrajectories` and `legacyMilestones` tables to `apps/backend/src/db/schema/trajectories.ts` — `legacyTrajectories` (id, user_id unique FK, impact_goal_label, impact_goal_target, current_impact_count, total_value_created, value_created_this_month, timestamps); `legacyMilestones` (id, legacy_traj_id FK, name, is_completed, completed_at nullable, order_index, created_at)
- [ ] T018 Run `drizzle-kit generate` from `apps/backend/` to produce Sprint 3 migration SQL in `apps/backend/drizzle/`

### Shared Types

- [ ] T019 Add `HomeResponse` discriminated union Zod schemas and TypeScript types to `libs/types/src/index.ts` — `HomeDataBase`, `UpcomingSessionDataSchema`, `ActivityFeedItemDataSchema`, `QuickStatsDataSchema`, `XpProgressDataSchema`, `RoiTodayDataSchema`, `StreakDataSchema`, `LifterImpactDataSchema`, `RiserHomeDataSchema`, `LifterHomeDataSchema`, `DualHomeDataSchema`, `HomeResponseSchema`
- [ ] T020 [P] Add `RiseResponse` discriminated union Zod schemas and TypeScript types to `libs/types/src/index.ts` — `TrajectoryMilestoneDataSchema`, `SkillsGapDataSchema`, `CareerTrajectoryDataSchema`, `LegacyMilestoneDataSchema`, `LegacyTrajectoryDataSchema`, `RiserRiseDataSchema`, `LifterRiseDataSchema`, `DualRiseDataSchema`, `RiseResponseSchema`

### Backend Services

- [ ] T021 Implement `apps/backend/src/services/home.service.ts` — `buildRiserHomeData(db, userId)` (loads profile, computes ROI from sessions today × SESSION_VALUE_INR, fetches last 5 activity_feed rows, fetches upcoming session, returns `RiserHomeData`); `buildLifterHomeData(db, userId)`; `buildDualHomeData(db, userId)`; `buildHomeData(db, userId, userType)` dispatcher; structured log on each builder call (no PII)
- [ ] T022 Implement `apps/backend/src/services/rise.service.ts` — `buildCareerTrajectoryData(db, userId)` (loads career_trajectories + milestones, computes skillsGap as goal_skills minus current_skills array diff, throws TRAJECTORY_NOT_FOUND if no row); `buildLegacyTrajectoryData(db, userId)`; `buildRiseData(db, userId, userType)` dispatcher

### Backend Routes

- [ ] T023 Implement `apps/backend/src/routes/home.ts` — `GET /api/home`; calls `requireAuth()`, calls `buildHomeData`, validates response with `HomeResponseSchema`, returns JSON; emits structured log (requestId, userId, duration, status)
- [ ] T024 [P] Implement `apps/backend/src/routes/rise.ts` — `GET /api/rise`; calls `requireAuth()`, calls `buildRiseData`, returns JSON; returns HTTP 404 `{ success: false, error: 'Trajectory not generated yet', code: 'TRAJECTORY_NOT_FOUND' }` on missing trajectory; structured log
- [ ] T025 Register `homeRouter` and `riseRouter` in `apps/backend/src/app.ts` (or routes index file)

### Seed Data

- [ ] T026 Create `apps/backend/src/db/seed/sprint3.ts` — seeds 3 test users (Priya: Riser, xp=450, streak=7, PM trajectory 2/5 milestones, current_skills=['sql','communication'], 5 activity feed rows, 1 upcoming session in 2h; Arjun: Lifter, legacy trajectory 47/100, 3/4 legacy milestones done, 5 activity rows; Ritu: Dual, xp=1200, streak=14, both trajectory sets, 5 activity rows); script is idempotent (upsert on user email)

**Checkpoint**: Run `npm run db:seed:sprint3` → `GET /api/home` and `GET /api/rise` return seeded data for all 3 user types. All Phase 2 tests pass.

---

## Phase 3: User Story 1 — Riser Home Dashboard (Priority: P1) 🎯 MVP

**Goal**: A Riser logs in, visits `/home`, and sees their Progress Card (XP/level/streak), ROI widget, Priority Actions (3 stubs), sidebar stats, upcoming session card, and recent activity feed. Mobile view shows stats strip above content.

**Independent Test**: Sign in as `priya@test.lyftrr.com` → navigate to `/home` → verify Progress Card shows "Explorer" 450/500 XP, streak flame, ROI widget, 3 priority action cards, sidebar with 5 activity items.

### Failing Tests (write first, must fail before T031)

- [ ] T027 [P] Write failing component test for `ProgressCard` (renders level name, XP bar ratio 450/500, flame icon) in `apps/frontend/src/components/home/__tests__/ProgressCard.test.tsx`
- [ ] T028 [P] Write failing component test for `RoiWidget` (renders "₹3,000" for 2 sessions, "₹0" for 0 sessions) in `apps/frontend/src/components/home/__tests__/RoiWidget.test.tsx`
- [ ] T029 [P] Write failing component test for `StreakWidget` (renders current streak days, longest streak, last active date) in `apps/frontend/src/components/home/__tests__/StreakWidget.test.tsx`
- [ ] T030 [P] Write failing component tests for sidebar components (`QuickStats` renders 3 stats, `UpcomingSession` renders session card and empty state, `ActivityFeed` renders 5 items, `MobileStatsStrip` renders above content and hidden at ≥1024px; test at 375px and 900px — strip visible at both; `QuickStats` desktop sidebar visible at 1024px only) in `apps/frontend/src/components/home/__tests__/sidebar.test.tsx`
- [ ] T031 Write failing RSC integration test for Riser home page (renders ProgressCard, RoiWidget, StreakWidget, PriorityActions, sidebar; fetches GET /api/home with mocked Riser response) in `apps/frontend/src/app/(protected)/home/__tests__/home-page-riser.test.tsx`

### Implementation

- [ ] T032 [P] [US1] Create `ProgressCard` component in `apps/frontend/src/components/home/ProgressCard.tsx` — receives `XpProgressData`; renders first name greeting, level name, XP progress bar (`currentXp / nextLevelThreshold`), streak count with flame icon; all colours via design tokens
- [ ] T033 [P] [US1] Create `RoiWidget` component in `apps/frontend/src/components/home/RoiWidget.tsx` — receives `RoiTodayData`; renders "Value unlocked today: ₹X,XXX" (formats with INR locale); uses `SESSION_VALUE_INR` from constants for display note text
- [ ] T034 [P] [US1] Create `StreakWidget` component in `apps/frontend/src/components/home/StreakWidget.tsx` — receives `StreakData`; renders current streak in days, longest streak, last active date formatted as relative string
- [ ] T035 [P] [US1] Create `PriorityActions` component in `apps/frontend/src/components/home/PriorityActions.tsx` — renders exactly 3 static stub action cards ("Complete your profile", "Request your first session", "Review session feedback") with CTA links; Sprint 3 stub — Pulse AI replacement in Sprint 6
- [ ] T036 [US1] Create sidebar components in `apps/frontend/src/components/home/sidebar/`: `QuickStats.tsx` (total sessions, sessions this month, match quality %); `UpcomingSession.tsx` (expert avatar, name, topic, time, Join button; empty state "No sessions scheduled"); `ActivityFeed.tsx` (last 5 items with event icon, description, relative timestamp)
- [ ] T037 [US1] Create `MobileStatsStrip` component in `apps/frontend/src/components/home/sidebar/MobileStatsStrip.tsx` — renders `QuickStatsData` as a horizontal strip; visible only at `< 1024px` (Tailwind `lg:hidden`); always visible without interaction (FR-006)
- [ ] T038 [US1] Create `apps/frontend/src/app/(protected)/home/page.tsx` — async RSC; calls `GET /api/home` server-side; for `userType === 'riser'`: renders `MobileStatsStrip` above main content (mobile), desktop layout with ProgressCard + RoiWidget + StreakWidget + PriorityActions in main area, right sidebar with QuickStats + UpcomingSession + ActivityFeed (hidden on mobile)

**Checkpoint**: User Story 1 complete. Riser dashboard renders with all widgets. Tests pass.

---

## Phase 4: User Story 2 — Lifter Home Dashboard (Priority: P2)

**Goal**: A Lifter visits `/home` and sees their impact-focused dashboard (Lives Impacted, Value Created, return rate %, Legacy Score) — no XP bar, no career goal, no ROI widget.

**Independent Test**: Sign in as `arjun@test.lyftrr.com` → `/home` → verify ImpactWidget shows "Lives Impacted: 47", Value Created displayed, no XP progress bar visible.

### Failing Tests (write first, must fail before T040)

- [ ] T039 [P] Write failing component test for `ImpactWidget` (renders Lives Impacted, Value Created total + month, return rate %, Legacy Score; no XP bar in output) in `apps/frontend/src/components/home/__tests__/ImpactWidget.test.tsx`
- [ ] T040 Write failing RSC integration test for Lifter home page (renders ImpactWidget, no ProgressCard XP bar, no RoiWidget, sidebar shows Lifter stats) in `apps/frontend/src/app/(protected)/home/__tests__/home-page-lifter.test.tsx`

### Implementation

- [ ] T041 [US2] Create `ImpactWidget` component in `apps/frontend/src/components/home/ImpactWidget.tsx` — receives `LifterImpactData`; renders "Lives Impacted" count, "Value Created" (total + this month in INR), "Return Rate", "Legacy Score"; all formatted with design tokens
- [ ] T042 [US2] Extend `apps/frontend/src/app/(protected)/home/page.tsx` — add Lifter branch: when `userType === 'lifter'` render `MobileStatsStrip` + `ImpactWidget` (no ProgressCard, no RoiWidget, no StreakWidget) + sidebar with Lifter quick stats

**Checkpoint**: User Stories 1 and 2 work independently. Sign-in as Priya → Riser view. Sign-in as Arjun → Lifter view. No shared state leak.

---

## Phase 5: User Story 3 — Dual Home Dashboard (Priority: P3)

**Goal**: A Dual user sees a "My Growth / My Impact" toggle on `/home`. Growth view shows Riser widgets; Impact view shows Lifter widgets. Toggle switches without page reload. Sidebar updates with the active view's stats.

**Independent Test**: Sign in as `ritu@test.lyftrr.com` → `/home` → verify toggle visible, Growth view active by default, click "My Impact" → Lifter ImpactWidget shows, click "My Growth" → Riser ProgressCard shows.

### Failing Tests (write first, must fail before T046)

- [ ] T043 Write failing unit tests for `view-toggle.store.ts` (`activeView` defaults to 'growth'; `setActiveView('impact')` updates state; `activeRiseView` defaults to 'career'; store does not persist across page reload) in `apps/frontend/src/stores/__tests__/view-toggle.store.test.ts`
- [ ] T044 [P] Write failing component test for `DualViewToggle` (renders "My Growth" and "My Impact" tabs; active tab has active style; click triggers `setActiveView`; keyboard accessible) in `apps/frontend/src/components/home/__tests__/DualViewToggle.test.tsx`
- [ ] T045 Write failing RSC integration test for Dual home page (toggle visible; Growth view renders ProgressCard; switching to Impact renders ImpactWidget; sidebar stats update) in `apps/frontend/src/app/(protected)/home/__tests__/home-page-dual.test.tsx`

### Implementation

- [ ] T046 [US3] Create `apps/frontend/src/stores/view-toggle.store.ts` — Zustand store; state: `activeView: 'growth' | 'impact'` and `activeRiseView: 'career' | 'legacy'`; actions: `setActiveView()`, `setActiveRiseView()`; NO `persist` (session-only per FR-023); no `process.env` access
- [ ] T047 [US3] Create `DualViewToggle` component in `apps/frontend/src/components/home/DualViewToggle.tsx` — "My Growth / My Impact" segmented control; reads `activeView` from store; calls `setActiveView` on click; keyboard and ARIA accessible; uses design tokens for active/inactive states
- [ ] T048 [US3] Extend `apps/frontend/src/app/(protected)/home/page.tsx` — add Dual branch: when `userType === 'dual'` render `DualViewToggle` above content area; conditionally render Riser panel (ProgressCard + RoiWidget + StreakWidget) or Lifter panel (ImpactWidget) based on `activeView` store state; sidebar stats update per active view (FR-013)

**Checkpoint**: All three home dashboard user stories (US1–US3) work independently. Toggle switches cleanly for Ritu.

---

## Phase 6: User Story 4 — Riser Rise (Trajectory) Page (Priority: P4)

**Goal**: A Riser visits `/rise` and sees a CSS Flexbox timeline from current role → goal role with 4–6 milestone cards, progress summary, ROI projection, and skills gap analysis tags (resolved via `SKILLS[key].label` — no inline strings).

**Independent Test**: Sign in as `priya@test.lyftrr.com` → `/rise` → verify timeline shows 5 milestone cards (2 unlocked), "2 of 5 milestones completed", projected LPA uplift displayed, skills gap tags render with no hardcoded strings.

### Failing Tests (write first, must fail before T053)

- [ ] T049 [P] Write failing component test for `MilestoneCard` (renders name, description, completion % ring, locked badge when `isUnlocked=false`, unlocked badge when `isUnlocked=true`) in `apps/frontend/src/components/rise/__tests__/MilestoneCard.test.tsx`
- [ ] T050 [P] Write failing component test for `TrajectoryTimeline` (renders "2 of 5 milestones completed", estimated time, ROI display, all milestone cards; CSS connecting line element present; when `milestones` prop is empty array renders "Your trajectory is being generated" without crashing) in `apps/frontend/src/components/rise/__tests__/TrajectoryTimeline.test.tsx`
- [ ] T051 [P] Write failing component test for `SkillsGap` (renders "have" tags and "need" tags; asserts that rendered tag text equals `SKILLS[key].label` for each key; asserts no literal skill string appears in component source via snapshot) in `apps/frontend/src/components/rise/__tests__/SkillsGap.test.tsx`
- [ ] T052 Write failing RSC integration test for Riser Rise page (fetches GET /api/rise with mocked Riser response; renders TrajectoryTimeline + SkillsGap; handles 404 with placeholder text) in `apps/frontend/src/app/(protected)/rise/__tests__/rise-page-riser.test.tsx`

### Implementation

- [ ] T053 [P] [US4] Create `MilestoneCard` component in `apps/frontend/src/components/rise/MilestoneCard.tsx` — receives `TrajectoryMilestoneData`; renders milestone name, description, completion percentage ring (CSS circle), locked/unlocked state badge; all colours via design tokens (`accent-cyan` for unlocked, `bg-elevated` for locked)
- [ ] T054 [P] [US4] Create `TrajectoryTimeline` component in `apps/frontend/src/components/rise/TrajectoryTimeline.tsx` — receives `CareerTrajectoryData`; CSS Flexbox column layout; pseudo-element vertical connecting line between milestones; renders current role → goal role header; maps milestones to `MilestoneCard`; "X of Y milestones completed" summary; "Projected value: ₹X LPA uplift" display; estimated time to goal
- [ ] T055 [US4] Create `SkillsGap` component in `apps/frontend/src/components/rise/SkillsGap.tsx` — receives `SkillsGapData`; renders two tag groups ("Skills You Have" / "Skills You Need"); resolves each skill key to display label via `SKILLS[key].label` import from `libs/constants`; no skill name string appears inline in this file
- [ ] T056 [US4] Create `apps/frontend/src/app/(protected)/rise/page.tsx` — async RSC; calls `GET /api/rise` server-side; for `userType === 'riser'`: renders `TrajectoryTimeline` + `SkillsGap`; on HTTP 404: renders "Your trajectory is being generated — check back soon" placeholder (no crash, no blank screen per FR edge case)

**Checkpoint**: User Story 4 complete. Riser Rise page renders timeline and skills gap. 404 handled gracefully.

---

## Phase 7: User Story 5 — Lifter Rise (Legacy Trajectory) Page (Priority: P5)

**Goal**: A Lifter visits `/rise` and sees their Legacy Trajectory: impact goal, progress counter ("47 of 100 Risers helped"), legacy milestone cards, and total value created.

**Independent Test**: Sign in as `arjun@test.lyftrr.com` → `/rise` → verify "47 of 100 Risers helped", 4 legacy milestones rendered (3 completed), Value Created total and this month shown; no career trajectory elements visible.

### Failing Tests (write first, must fail before T060)

- [ ] T057 [P] Write failing component test for `LegacyProgress` (renders impact goal label, "47 of 100 Risers helped", progress bar at 47%, Value Created total and month in INR) in `apps/frontend/src/components/rise/__tests__/LegacyProgress.test.tsx`
- [ ] T058 [P] Write failing component test for `LegacyMilestones` (renders all legacy milestones; completed milestones show checkmark; pending milestones show open state; correct order via orderIndex) in `apps/frontend/src/components/rise/__tests__/LegacyMilestones.test.tsx`
- [ ] T059 Write failing RSC integration test for Lifter Rise page (fetches GET /api/rise mocked Lifter response; renders LegacyProgress + LegacyMilestones; no TrajectoryTimeline or SkillsGap present) in `apps/frontend/src/app/(protected)/rise/__tests__/rise-page-lifter.test.tsx`

### Implementation

- [ ] T060 [P] [US5] Create `LegacyProgress` component in `apps/frontend/src/components/rise/LegacyProgress.tsx` — receives `LegacyTrajectoryData`; renders impact goal label, "X of Y Risers helped" with progress bar (currentImpactCount / impactGoalTarget ratio), Value Created total + this month in INR format; uses `accent-gold` token for Lifter theming
- [ ] T061 [P] [US5] Create `LegacyMilestones` component in `apps/frontend/src/components/rise/LegacyMilestones.tsx` — receives `LegacyMilestoneData[]`; renders ordered list with completed (checkmark + completedAt date) and pending (open circle) states; uses design tokens
- [ ] T062 [US5] Extend `apps/frontend/src/app/(protected)/rise/page.tsx` — add Lifter branch: when `userType === 'lifter'` render `LegacyProgress` + `LegacyMilestones`; assert no `TrajectoryTimeline`, `SkillsGap` rendered in this branch

**Checkpoint**: US4 and US5 both work independently. Priya sees career trajectory, Arjun sees legacy trajectory.

---

## Phase 8: User Story 6 — Dual Rise Page Toggle (Priority: P6)

**Goal**: A Dual user visits `/rise` and can toggle between "Career Trajectory" (Riser view) and "Legacy Trajectory" (Lifter view). Toggle defaults to Career. State persists within the session (no cross-session persistence required).

**Independent Test**: Sign in as `ritu@test.lyftrr.com` → `/rise` → verify "Career Trajectory / Legacy Trajectory" toggle; Career active by default; click "Legacy Trajectory" → LegacyProgress renders; click back → TrajectoryTimeline renders; page reload resets to Career.

### Failing Tests (write first, must fail before T065)

- [ ] T063 [P] Write failing component test for `RiseToggle` ("Career Trajectory" and "Legacy Trajectory" tabs; active tab styled; click calls `setActiveRiseView`; keyboard accessible; ARIA role="tablist") in `apps/frontend/src/components/rise/__tests__/RiseToggle.test.tsx`
- [ ] T064 Write failing RSC integration test for Dual Rise page (renders `RiseToggle`; Career view shows `TrajectoryTimeline`; switching to Legacy shows `LegacyProgress` + `LegacyMilestones`; toggle state from `view-toggle.store` drives active view) in `apps/frontend/src/app/(protected)/rise/__tests__/rise-page-dual.test.tsx`

### Implementation

- [ ] T065 [US6] Create `RiseToggle` component in `apps/frontend/src/components/rise/RiseToggle.tsx` — "Career Trajectory / Legacy Trajectory" segmented tab control; reads `activeRiseView` from `view-toggle.store`; calls `setActiveRiseView` on click; keyboard and ARIA accessible; uses design tokens for active/inactive states
- [ ] T066 [US6] Extend `apps/frontend/src/app/(protected)/rise/page.tsx` — add Dual branch: when `userType === 'dual'` render `RiseToggle` + conditionally render `TrajectoryTimeline` + `SkillsGap` (Career) or `LegacyProgress` + `LegacyMilestones` (Legacy) based on `activeRiseView` store state; both trajectory datasets are pre-fetched in the RSC

**Checkpoint**: All 6 user stories complete. All three users see correct views on both pages. Dual toggle works on both Home and Rise.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: Accessibility, performance validation, CI static analysis, and Lighthouse CI.

- [ ] T067 [P] Add axe-core WCAG 2.1 AA accessibility tests for Home page widget components (ProgressCard, RoiWidget, ImpactWidget, DualViewToggle, UpcomingSession, ActivityFeed — all pass with no violations) in `apps/frontend/src/app/(protected)/home/__tests__/accessibility.test.tsx`
- [ ] T068 [P] Add axe-core WCAG 2.1 AA accessibility tests for Rise page components (MilestoneCard, TrajectoryTimeline, SkillsGap, LegacyProgress, RiseToggle — all pass with no violations) in `apps/frontend/src/app/(protected)/rise/__tests__/accessibility.test.tsx`
- [ ] T069 Configure Lighthouse CI for `/home` and `/rise` routes asserting ≥ 95 Performance, Accessibility, Best Practices in `lighthouserc.js` (or `.github/workflows/lighthouse.yml`)
- [ ] T070 [P] Add CI grep assertion to verify no hardcoded hex values (`#[0-9a-fA-F]{3,6}`) or raw `px` literals in `apps/frontend/src/components/home/` and `apps/frontend/src/components/rise/` files — add to `.github/workflows/lint.yml`
- [ ] T071 [P] Add CI grep assertion to verify `SkillsGap.tsx` only references `SKILLS[` and never contains inline skill label strings — add to `.github/workflows/lint.yml`

### Error Boundaries — Constitution IX (C1 remediation)

- [ ] T072 [P] Write failing test: `apps/frontend/src/app/(protected)/home/error.tsx` renders "Dashboard unavailable — try again" skeleton with a retry button when the page throws (simulated `GET /api/home` rejection) in `apps/frontend/src/app/(protected)/home/__tests__/home-error.test.tsx`
- [ ] T073 [P] Write failing test: `apps/frontend/src/app/(protected)/rise/error.tsx` renders "Your trajectory is unavailable — try again" with retry button on simulated `GET /api/rise` rejection in `apps/frontend/src/app/(protected)/rise/__tests__/rise-error.test.tsx`
- [ ] T074 [P] Implement `apps/frontend/src/app/(protected)/home/error.tsx` — Next.js `'use client'` error boundary; renders "Dashboard unavailable — try again" heading and a retry button calling `reset()`; never blank screen (Constitution IX)
- [ ] T075 [P] Implement `apps/frontend/src/app/(protected)/rise/error.tsx` — Next.js `'use client'` error boundary; renders "Your trajectory is unavailable — try again" with retry button calling `reset()`; never blank screen (Constitution IX)

### Coverage Thresholds — SC-010 (H2 remediation)

- [ ] T076 Configure Vitest coverage thresholds: set `coverage.thresholds.lines: 80` in `apps/backend/vitest.config.ts` and `coverage.thresholds.lines: 70` in `apps/frontend/vitest.config.ts` — CI run fails if thresholds are not met (SC-010)

### Overflow Assertion — SC-009 (H3 remediation)

- [ ] T077 Add Playwright test asserting no horizontal overflow on `/home` at 375px viewport: `page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)` returns `true` in `apps/frontend/e2e/home-overflow.test.ts` (SC-009)

### Nav Config Verification — Constitution V (M1 remediation)

- [ ] T078 Verify `nav.config.ts` includes route entries for `/home` and `/rise` (Constitution V: config-driven navigation); add entries if absent — must complete before Phase 3 frontend rendering work begins

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately; T002, T003 parallel with T001
- **Foundational (Phase 2)**: Depends on Phase 1 constants files — **BLOCKS all user story phases**
  - T005–T013 (failing tests) can all run in parallel before any schema work
  - T014–T017 (schema) can run in parallel once Phase 1 is done
  - T018 (drizzle-kit generate) requires T014–T017
  - T019–T020 (types) can run in parallel with T014–T017
  - T021–T022 (services) require T018 (migration) + T019–T020 (types)
  - T023–T025 (routes + seed) require T021–T022
- **User Story Phases (3–8)**: All depend on Phase 2 completion; US phases can then proceed in priority order or in parallel with separate developers
- **Polish (Phase 9)**: Requires all user story phases complete

### User Story Dependencies

| Story | Depends On | Can Parallelize With |
|-------|-----------|---------------------|
| US1 (Riser Home, P1) | Phase 2 complete | US2, US3 (different components) |
| US2 (Lifter Home, P2) | Phase 2 complete | US1, US3 (different components) |
| US3 (Dual Home, P3) | Phase 2 + US1/US2 components exist | US4 (different page) |
| US4 (Riser Rise, P4) | Phase 2 complete | US1, US2, US5 (different page) |
| US5 (Lifter Rise, P5) | Phase 2 complete | US4 (different components) |
| US6 (Dual Rise, P6) | US4 + US5 components exist; view-toggle store (T046) | — |

### Within Each User Story

1. Write failing tests → assert they fail
2. Implement components/services → watch tests pass
3. Verify story checkpoint independently before advancing

---

## Parallel Execution Examples

### Phase 2 — Maximum Parallelism

```
Parallel batch A (failing tests — no file conflicts):
  T005 xp-levels.test.ts
  T006 home-schemas.test.ts
  T007 rise-schemas.test.ts
  T008 sprint3-migration.test.ts
  T009 home.service.test.ts
  T010 rise.service.test.ts
  T011 home.test.ts (integration)
  T012 rise.test.ts (integration)
  T013 sprint3-seed.test.ts

Parallel batch B (schema files — different files):
  T015 trajectories.ts (career + legacy tables)
  T016 activity-feed.ts
  After T014 profiles.ts + T015 + T016 + T017 → T018 drizzle-kit generate

Parallel batch C (types — different files):
  T019 libs/types home schemas
  T020 libs/types rise schemas
```

### Phase 3 — US1 Component Parallelism

```
Parallel batch (all different component files):
  T027 ProgressCard.test.tsx (write failing)
  T028 RoiWidget.test.tsx (write failing)
  T029 StreakWidget.test.tsx (write failing)
  T030 sidebar.test.tsx (write failing)

After tests fail → parallel implementation batch:
  T032 ProgressCard.tsx
  T033 RoiWidget.tsx
  T034 StreakWidget.tsx
  T035 PriorityActions.tsx
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001–T004)
2. Complete Phase 2: Foundational (T005–T026) — CRITICAL
3. Complete Phase 3: User Story 1 (T027–T038)
4. **STOP and VALIDATE**: Sign in as Priya → `/home` → verify all Riser widgets
5. If validated → proceed to US2, US3, US4, US5, US6 in order

### Incremental Delivery

1. Phase 1 + 2 → Backend fully operational for all 3 user types
2. US1 → Riser Home Dashboard functional
3. US2 → Lifter Home Dashboard functional
4. US3 → Dual Home Dashboard functional
5. US4 → Riser Rise page functional
6. US5 → Lifter Rise page functional
7. US6 → Dual Rise toggle functional
8. Phase 9 → Accessibility, Lighthouse, CI checks

---

## Notes

- [P] tasks = different files, no blocking dependencies within the same phase
- Constitution XIV (TDD): all test tasks must be written and confirmed failing BEFORE the corresponding implementation tasks
- `SkillsGap.tsx` must never contain inline skill strings — T051 component test verifies this; T071 CI grep enforces it in every PR
- `PriorityActions.tsx` stub content is intentionally hardcoded (spec Assumption: "one-off static stubs for Sprint 3")
- `view-toggle.store.ts` must NOT use `persist` middleware — toggle state is session-only (FR-023)
- All component colours MUST use Tailwind design tokens — T070 CI grep enforces no raw hex in component dirs
