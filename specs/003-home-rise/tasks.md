# Tasks: Home Dashboard and Rise (Trajectory) Page

**Input**: Design documents from `/specs/003-home-rise/`
**Prerequisites**: plan.md ✅ | spec.md ✅ | research.md ✅ | data-model.md ✅ | contracts/ ✅ | quickstart.md ✅

**Updated**: 2026-04-20 (alignment pass — source of truth: docs/user-stories-phase-1-revised.csv)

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
- [ ] T006 [P] Write failing Zod parse tests for `HomeResponseSchema` covering Riser shape (includes `trajectorySummary`, `skillProgressItems`, `recommendedMentors`, `weeklyActions`, `communityFeed`, `valueUnlocked`; rejects shape with `roi_today` key), Lifter shape (includes `skillsInDemand`, `valueCreatedOverview`, `pendingRequests`, `profileStrength`; rejects shape with `livesImpacted`, `legacyScore`, `returnRatePct`), Dual shape, and wrong `userType` in `libs/types/src/__tests__/home-schemas.test.ts`
- [ ] T007 [P] Write failing Zod parse tests for `RiseResponseSchema` (all three `userType` shapes, `TRAJECTORY_NOT_FOUND` 404 shape) in `libs/types/src/__tests__/rise-schemas.test.ts`
- [ ] T008 [P] Write failing DB migration integration test (all 5 new tables exist with correct FK constraints, `profiles` has new columns, `trajectory_milestones` has `career_value_inr` column) in `apps/backend/src/db/__tests__/sprint3-migration.test.ts`
- [ ] T009 [P] Write failing unit tests for `home.service.ts` (`buildRiserHomeData` returns shape including `trajectorySummary`, `skillProgressItems`, `recommendedMentors`, `weeklyActions`, `communityFeed`, `valueUnlocked`; assert result does NOT contain `roi_today` key; `buildLifterHomeData` returns `skillsInDemand`, `valueCreatedOverview`, `pendingRequests`, `profileStrength`; assert result does NOT contain `livesImpacted`, `legacyScore`, `returnRatePct` keys; `computeValueUnlocked` returns 0 for no completed milestones; `computeProfileStrength` returns 100 for complete profile and correct score + tips for partial) in `apps/backend/src/services/__tests__/home.service.test.ts`
- [ ] T010 [P] Write failing unit tests for `rise.service.ts` (`buildCareerTrajectoryData` returns milestones + skillsGap, `buildLegacyTrajectoryData` returns impact count, no trajectory row throws `TRAJECTORY_NOT_FOUND`) in `apps/backend/src/services/__tests__/rise.service.test.ts`
- [ ] T011 [P] Write failing integration tests for `GET /api/home` (Riser response has `trajectorySummary`/`skillProgressItems`/`recommendedMentors`/`weeklyActions`/`communityFeed`/`valueUnlocked`; Lifter response has `skillsInDemand`/`valueCreatedOverview`/`pendingRequests`/`profileStrength`; Dual response has both panels; 401 when unauthenticated) in `apps/backend/src/routes/__tests__/home.test.ts`
- [ ] T012 [P] Write failing integration tests for `GET /api/rise` (Riser shape, Lifter shape, Dual shape, 404 when no trajectory, 401 unauthenticated) in `apps/backend/src/routes/__tests__/rise.test.ts`
- [ ] T013 Write failing idempotency test for seed script (run twice → same row counts, no duplicate UUIDs, idempotent on recommended_mentor_rows, skill_progress_items, community feed, weekly_action_cards, pending sessions) in `apps/backend/src/db/seed/__tests__/sprint3-seed.test.ts`

### Schema Implementation

- [ ] T014 Extend `apps/backend/src/db/schema/profiles.ts` — add columns: `current_skills` (jsonb default []), `current_xp` (integer default 0), `streak_days` (integer default 0), `longest_streak` (integer default 0), `last_active_at` (timestamp nullable), `match_quality_avg_pct` (real default 0), `expertise_areas` (jsonb default [])
- [ ] T015 [P] Create `apps/backend/src/db/schema/trajectories.ts` — define `careerTrajectories` (id, user_id unique FK→users, current_role, goal_role, estimated_months, projected_lpa_uplift, goal_skills jsonb, current_stage_name, overall_progress_pct, timestamps) and `trajectoryMilestones` (id, trajectory_id FK, name, description, completion_pct, `career_value_inr` integer, is_unlocked, order_index, is_completed, created_at); unique index on (trajectory_id, order_index)
- [ ] T016 [P] Create `apps/backend/src/db/schema/trajectories.ts` extension — add `legacyTrajectories` (id, user_id unique FK, impact_goal_label, impact_goal_target, current_impact_count, total_value_created, value_created_this_month, timestamps) and `legacyMilestones` (id, legacy_traj_id FK, name, is_completed, completed_at nullable, order_index, created_at) tables to `apps/backend/src/db/schema/trajectories.ts`
- [ ] T017 [P] Create `apps/backend/src/db/schema/activity-feed.ts` — define `activityEventTypeEnum` ('session_completed', 'badge_earned', 'milestone_reached', 'level_up', 'streak_milestone') and `activityFeed` table (id, user_id FK→users with cascade, event_type, description, actor_name, actor_avatar_url, created_at); index on (created_at DESC) for platform-wide feed queries
- [ ] T018 Run `drizzle-kit generate` from `apps/backend/` to produce Sprint 3 migration SQL in `apps/backend/drizzle/`

### Shared Types

- [ ] T019 Add `HomeResponse` Zod schemas and TypeScript types to `libs/types/src/index.ts` — `XpProgressDataSchema`, `ValueUnlockedCardDataSchema` (career_value_unlocked field, NO sessions_today or daily_roi field), `StreakDataSchema`, `TrajectorySummaryDataSchema` (stage_name, next_milestone_title, overall_progress_pct), `SkillProgressItemSchema` (skill_key, current_level, target_level), `RecommendedMentorSchema` (lifter_id, name, avatar_url, expertise_areas, match_score_pct), `WeeklyActionCardSchema` (title, description, cta_label, cta_route), `CommunityFeedItemDataSchema` (actor_name, actor_avatar_url, event_type, description, created_at), `SkillInDemandSchema`, `ValueCreatedOverviewSchema`, `PendingSessionRequestSchema`, `ProfileStrengthDataSchema` (score 0–100, tips string[]), `QuickStatsDataSchema`, `UpcomingSessionDataSchema`, `RiserHomeDataSchema`, `LifterHomeDataSchema`, `DualHomeDataSchema`, `HomeResponseSchema`
- [ ] T020 [P] Add `RiseResponse` discriminated union Zod schemas to `libs/types/src/index.ts` — `TrajectoryMilestoneDataSchema`, `SkillsGapDataSchema`, `CareerTrajectoryDataSchema`, `LegacyMilestoneDataSchema`, `LegacyTrajectoryDataSchema`, `RiserRiseDataSchema`, `LifterRiseDataSchema`, `DualRiseDataSchema`, `RiseResponseSchema`

### Backend Services

- [ ] T021 Implement `apps/backend/src/services/home.service.ts` — `buildRiserHomeData(db, userId)` (loads profile XP/streak/current_skills, trajectory summary from career_trajectories, skill progress items from seeded data, recommended mentors from seeded data, weekly actions from seeded data, community feed = last 5 platform-wide activityFeed rows NOT filtered by userId, calls `computeValueUnlocked`); `computeValueUnlocked(db, userId)` (sums `trajectory_milestones.career_value_inr` WHERE `is_completed = true` for this user — NOT sessions × SESSION_VALUE_INR); `buildLifterHomeData(db, userId)` (skills in demand from seeded data, value created overview from sessions aggregate, pending requests = sessions WHERE status='pending' AND lifter_id=userId, profile strength via `computeProfileStrength`); `computeProfileStrength(profile, serviceOfferingsCount)` (pure function: score = field completeness %, tips = templated strings for missing fields); `buildDualHomeData(db, userId)` (loads both panels); `buildHomeData(db, userId, userType)` dispatcher
- [ ] T022 Implement `apps/backend/src/services/rise.service.ts` — `buildCareerTrajectoryData(db, userId)` (loads career_trajectories + milestones, computes skillsGap as goal_skills minus current_skills array diff, throws TRAJECTORY_NOT_FOUND if no row); `buildLegacyTrajectoryData(db, userId)`; `buildRiseData(db, userId, userType)` dispatcher; structured log on each builder call (no PII)

### Backend Routes

- [ ] T023 Implement `apps/backend/src/routes/home.ts` — `GET /api/home`; calls `requireAuth()`, calls `buildHomeData`, validates response with `HomeResponseSchema`, returns JSON; emits structured log (requestId, userId, duration, status — no PII)
- [ ] T024 [P] Implement `apps/backend/src/routes/rise.ts` — `GET /api/rise`; calls `requireAuth()`, calls `buildRiseData`, returns JSON; returns HTTP 404 `{ success: false, error: 'Trajectory not generated yet', code: 'TRAJECTORY_NOT_FOUND' }` on missing trajectory; structured log
- [ ] T025 Register `homeRouter` and `riseRouter` in `apps/backend/src/app.ts`

### Seed Data

- [ ] T026 Create `apps/backend/src/db/seed/sprint3.ts` — seeds 3 test users idempotently: Priya (Riser, xp=450, streak=7, career trajectory 2/5 milestones completed, career_value_inr per milestone, current_skills=['sql','communication'], 3 skill_progress_items, 3 recommended_mentor_rows → Arjun + 2 Lifters, 3 weekly_action_cards, 1 upcoming session in 2h); Arjun (Lifter, legacy trajectory 47/100, 3/4 legacy milestones completed, 2 pending session requests with status='pending', 3 skills_in_demand rows linked to expertise areas, value_created_total); Ritu (Dual, xp=1200, streak=14, both trajectory sets, skill progress items, pending requests); seeds 5 activity_feed rows as platform-wide community events (NOT user-scoped personal events, description must not contain email patterns); script is idempotent (upsert on user email)

**Checkpoint**: Run `npm run db:seed:sprint3` → `GET /api/home` returns correct shapes for all 3 users. `GET /api/rise` returns trajectory data. All Phase 2 tests pass.

---

## Phase 3: User Story 1 — Riser Home Dashboard (Priority: P1) 🎯 MVP

**Goal**: A Riser logs in, visits `/home`, and sees Trajectory Summary Widget, Skill Progress Snapshot, Recommended Mentors, Weekly Actions, Community Feed (platform-wide), Value Unlocked card (cumulative milestone-based), Progress Card, and Streak Widget.

**Independent Test**: Sign in as `priya@test.lyftrr.com` → navigate to `/home` → verify Value Unlocked card shows cumulative milestone career value (NOT sessions × ₹1,500), Trajectory Summary Widget links to `/rise`, SkillProgressSnapshot resolves skill labels from SKILLS constant, RecommendedMentors shows 3 Lifter cards, CommunityFeed shows 5 platform-wide events.

### Failing Tests (write first, must fail before T036)

- [ ] T027 [P] Write failing component test for `ProgressCard` (renders level name, XP bar ratio 450/500, streak flame icon) in `apps/frontend/src/components/home/__tests__/ProgressCard.test.tsx`
- [ ] T028 [P] Write failing component test for `ValueUnlockedCard` (renders cumulative milestone-based career value ₹X,XX,XXX; does NOT accept a `sessions_today` prop; snapshot asserts no "today" or "daily" text appears in rendered output) in `apps/frontend/src/components/home/__tests__/ValueUnlockedCard.test.tsx`
- [ ] T029 [P] Write failing component test for `StreakWidget` (renders current streak days, longest streak, last active date formatted as relative string) in `apps/frontend/src/components/home/__tests__/StreakWidget.test.tsx`
- [ ] T030 [P] Write failing component test for `TrajectorySummaryWidget` (renders stage name, next milestone title, progress %; asserts a `<Link href="/rise">` wraps the widget; renders loading skeleton when prop is null) in `apps/frontend/src/components/home/__tests__/TrajectorySummaryWidget.test.tsx`
- [ ] T031 [P] Write failing component test for `SkillProgressSnapshot` (resolves display labels via `SKILLS[key].label`; snapshot asserts no raw skill string appears as literal text in component source; renders 2–3 skill rows with level indicator badges) in `apps/frontend/src/components/home/__tests__/SkillProgressSnapshot.test.tsx`
- [ ] T032 [P] Write failing component test for `RecommendedMentors` (renders 3 Lifter cards for seed fixture: name, avatar, expertise, match score %; each card has `href="/connect/{lifterId}"`; renders empty state when array is empty) in `apps/frontend/src/components/home/__tests__/RecommendedMentors.test.tsx`
- [ ] T033 [P] Write failing component test for `WeeklyActions` (renders 3 card titles from prop data; snapshot asserts none of the card title strings appear hardcoded in component source) in `apps/frontend/src/components/home/__tests__/WeeklyActions.test.tsx`
- [ ] T034 [P] Write failing component test for `CommunityFeed` (renders 5 platform-wide activity events with actor name, event type icon, description, relative timestamp; renders empty state when array is empty) in `apps/frontend/src/components/home/__tests__/CommunityFeed.test.tsx`
- [ ] T035 [P] Write failing component tests for sidebar components (`QuickStats` renders 3 stats; `UpcomingSession` renders session card with Join button and empty state "No sessions scheduled"; `MobileStatsStrip` hidden at ≥ 1024px, visible at 375px) in `apps/frontend/src/components/home/__tests__/sidebar.test.tsx`
- [ ] T036 Write failing RSC integration test for Riser home page (renders ProgressCard, ValueUnlockedCard, StreakWidget, TrajectorySummaryWidget, SkillProgressSnapshot, RecommendedMentors, WeeklyActions, CommunityFeed; asserts no `RoiWidget` or `roi_today` data rendered; fetches `GET /api/home` with mocked Riser response) in `apps/frontend/src/app/(protected)/home/__tests__/home-page-riser.test.tsx`

### Implementation

- [ ] T037 [P] [US1] Create `ProgressCard` component in `apps/frontend/src/components/home/ProgressCard.tsx` — receives `XpProgressData`; renders first name greeting, level name, XP progress bar (`currentXp / nextLevelThreshold`), streak count with flame icon; all colours via design tokens
- [ ] T038 [P] [US1] Create `ValueUnlockedCard` component in `apps/frontend/src/components/home/ValueUnlockedCard.tsx` — receives `ValueUnlockedCardData`; renders "Career value unlocked: ₹X,XX,XXX" (cumulative milestone-based); does NOT compute or reference daily sessions × ₹1,500; no `sessions_today` prop accepted
- [ ] T039 [P] [US1] Create `StreakWidget` component in `apps/frontend/src/components/home/StreakWidget.tsx` — receives `StreakData`; renders current streak in days, longest streak, last active date as relative string
- [ ] T040 [P] [US1] Create `TrajectorySummaryWidget` component in `apps/frontend/src/components/home/TrajectorySummaryWidget.tsx` — receives `TrajectorySummaryData`; renders stage name, next milestone title, overall progress %; entire widget wrapped in `<Link href="/rise">` for navigation; loading skeleton when data is null
- [ ] T041 [P] [US1] Create `SkillProgressSnapshot` component in `apps/frontend/src/components/home/SkillProgressSnapshot.tsx` — receives `SkillProgressItem[]`; resolves each skill key to display name via `SKILLS[key].label` import from `libs/constants`; renders 2–3 rows with level indicator badges; no skill name string appears inline in this file
- [ ] T042 [P] [US1] Create `RecommendedMentors` component in `apps/frontend/src/components/home/RecommendedMentors.tsx` — receives `RecommendedMentor[]`; renders 3–5 Lifter cards (name, avatar, expertise tag chips, match score %); each card is `<Link href="/connect/{lifterId}">` for navigation; empty state renders "No mentors yet" when array is empty
- [ ] T043 [P] [US1] Create `WeeklyActions` component in `apps/frontend/src/components/home/WeeklyActions.tsx` — receives `WeeklyActionCard[]`; renders 3 action cards with title, description, and CTA button using `cta_label` + `cta_route` from prop; content is NOT hardcoded in the component
- [ ] T044 [P] [US1] Create `CommunityFeed` component in `apps/frontend/src/components/home/CommunityFeed.tsx` — receives `CommunityFeedItem[]` (platform-wide, NOT user-scoped personal events); renders actor name/avatar, event type icon, description, relative timestamp; empty state when array is empty
- [ ] T045 [US1] Create sidebar components in `apps/frontend/src/components/home/sidebar/`: `QuickStats.tsx` (total sessions, sessions this month, match quality %); `UpcomingSession.tsx` (expert avatar, name, topic, time, Join button; empty state "No sessions scheduled"); `MobileStatsStrip.tsx` (horizontal strip of `QuickStatsData`; `lg:hidden` — visible only at `< 1024px`)
- [ ] T046 [US1] Create `apps/frontend/src/app/(protected)/home/page.tsx` — async RSC; calls `GET /api/home` server-side; Riser branch: renders `MobileStatsStrip` above content on mobile, desktop layout with ProgressCard + ValueUnlockedCard + StreakWidget + TrajectorySummaryWidget + SkillProgressSnapshot + RecommendedMentors + WeeklyActions + CommunityFeed in main area, right sidebar with QuickStats + UpcomingSession (hidden on mobile)

**Checkpoint**: User Story 1 complete. Riser dashboard renders all widgets. `ValueUnlockedCard` shows cumulative milestone value. Tests pass.

---

## Phase 4: User Story 2 — Lifter Home Dashboard (Priority: P2)

**Goal**: A Lifter visits `/home` and sees Skills in Demand, Value Created Overview, Pending Requests with Accept/Decline stubs, and Profile Strength. No XP bar, no career goal widget, no Lives Impacted, no Legacy Score on the Home page.

**Independent Test**: Sign in as `arjun@test.lyftrr.com` → `/home` → verify SkillsInDemand shows 3 trending skill chips, ValueCreatedOverview shows total + monthly, PendingRequests shows 2 requests with Accept/Decline buttons, ProfileStrength shows score + 2 tips; no XP progress bar visible; word "earnings" does not appear anywhere.

### Failing Tests (write first, must fail before T051)

- [ ] T047 [P] Write failing component test for `SkillsInDemand` (resolves skill labels via `SKILLS[key].label`; renders 3–5 trending skill chips with demand level indicator; snapshot asserts no raw skill string appears hardcoded in component source) in `apps/frontend/src/components/home/__tests__/SkillsInDemand.test.tsx`
- [ ] T048 [P] Write failing component test for `ValueCreatedOverview` (renders total value created and this month in INR format; snapshot asserts word "earnings" does NOT appear anywhere in rendered output) in `apps/frontend/src/components/home/__tests__/ValueCreatedOverview.test.tsx`
- [ ] T049 [P] Write failing component test for `PendingRequests` (renders 2 requests with Riser name, topic, time, and Accept/Decline buttons; button onClick calls toast "Coming in Sprint 5"; renders empty state when array is empty) in `apps/frontend/src/components/home/__tests__/PendingRequests.test.tsx`
- [ ] T050 [P] Write failing component test for `ProfileStrength` (renders circular score 65/100 and 2 tip strings; hides tips section entirely when tips array is empty) in `apps/frontend/src/components/home/__tests__/ProfileStrength.test.tsx`
- [ ] T051 Write failing RSC integration test for Lifter home page (renders SkillsInDemand, ValueCreatedOverview, PendingRequests, ProfileStrength; asserts no ProgressCard XP bar rendered; asserts no `livesImpacted`, `legacyScore`, `returnRatePct` keys in consumed response; no ValueUnlockedCard; no StreakWidget) in `apps/frontend/src/app/(protected)/home/__tests__/home-page-lifter.test.tsx`

### Implementation

- [ ] T052 [P] [US2] Create `SkillsInDemand` component in `apps/frontend/src/components/home/SkillsInDemand.tsx` — receives `SkillInDemand[]`; resolves skill display names via `SKILLS[key].label`; renders 3–5 trending skill chips with demand level indicator; no skill name string appears inline in this file
- [ ] T053 [P] [US2] Create `ValueCreatedOverview` component in `apps/frontend/src/components/home/ValueCreatedOverview.tsx` — receives `ValueCreatedOverviewData`; renders total value created (all time) and this month; uses "value created" / "Value Created" language per constitution guide; the word "earnings" must not appear anywhere in this file
- [ ] T054 [P] [US2] Create `PendingRequests` component in `apps/frontend/src/components/home/PendingRequests.tsx` — receives `PendingSessionRequest[]`; renders each request with Riser name/avatar, topic, time; Accept button and Decline button are UI stubs — onClick dispatches "Coming in Sprint 5" toast; empty state when array is empty
- [ ] T055 [P] [US2] Create `ProfileStrength` component in `apps/frontend/src/components/home/ProfileStrength.tsx` — receives `ProfileStrengthData`; renders circular score (0–100) and tip strings list; when tips array is empty the tips section is not rendered at all
- [ ] T056 [US2] Extend `apps/frontend/src/app/(protected)/home/page.tsx` — add Lifter branch: renders `MobileStatsStrip` + `SkillsInDemand` + `ValueCreatedOverview` + `PendingRequests` + `ProfileStrength` + sidebar with Lifter quick stats; no ProgressCard, no ValueUnlockedCard, no StreakWidget, no TrajectorySummaryWidget, no RecommendedMentors rendered in this branch

**Checkpoint**: US1 and US2 work independently. Sign in as Priya → Riser view. Sign in as Arjun → Lifter view. No shared state leak between branches.

---

## Phase 5: User Story 3 — Dual Home Dashboard (Priority: P3)

**Goal**: A Dual user sees a "My Growth / My Impact" toggle on `/home`. Growth view shows all Riser widgets; Impact view shows all Lifter widgets. Toggle switches without page reload. Sidebar stats update per active view.

**Independent Test**: Sign in as `ritu@test.lyftrr.com` → `/home` → verify toggle visible, Growth view active by default showing ProgressCard + TrajectorySummaryWidget + SkillProgressSnapshot + RecommendedMentors; click "My Impact" → SkillsInDemand + ValueCreatedOverview + PendingRequests + ProfileStrength render; click "My Growth" → Riser widgets restore; page reload resets to Growth.

### Failing Tests (write first, must fail before T059)

- [ ] T057 Write failing unit tests for `view-toggle.store.ts` (`activeView` defaults to `'growth'`; `setActiveView('impact')` updates state; `activeRiseView` defaults to `'career'`; store does not use `persist` middleware — state resets on page reload) in `apps/frontend/src/stores/__tests__/view-toggle.store.test.ts`
- [ ] T058 [P] Write failing component test for `DualViewToggle` (renders "My Growth" and "My Impact" tabs; active tab has active style; click triggers `setActiveView`; keyboard accessible with ARIA role="tablist") in `apps/frontend/src/components/home/__tests__/DualViewToggle.test.tsx`
- [ ] T059 Write failing RSC integration test for Dual home page (DualViewToggle visible; Growth view renders ProgressCard + TrajectorySummaryWidget + SkillProgressSnapshot + RecommendedMentors; Impact view renders SkillsInDemand + ValueCreatedOverview + PendingRequests + ProfileStrength; sidebar stats update per active view) in `apps/frontend/src/app/(protected)/home/__tests__/home-page-dual.test.tsx`

### Implementation

- [ ] T060 [US3] Create `apps/frontend/src/stores/view-toggle.store.ts` — Zustand store; state: `activeView: 'growth' | 'impact'` and `activeRiseView: 'career' | 'legacy'`; actions: `setActiveView()`, `setActiveRiseView()`; NO `persist` middleware (session-only per FR-023); no `process.env` access
- [ ] T061 [US3] Create `DualViewToggle` component in `apps/frontend/src/components/home/DualViewToggle.tsx` — "My Growth / My Impact" segmented control; reads `activeView` from `view-toggle.store`; calls `setActiveView` on click; keyboard and ARIA accessible; uses design tokens for active/inactive states
- [ ] T062 [US3] Extend `apps/frontend/src/app/(protected)/home/page.tsx` — add Dual branch: render `DualViewToggle` above content; conditionally render full Riser Growth panel (ProgressCard + ValueUnlockedCard + StreakWidget + TrajectorySummaryWidget + SkillProgressSnapshot + RecommendedMentors + WeeklyActions + CommunityFeed) or Lifter Impact panel (SkillsInDemand + ValueCreatedOverview + PendingRequests + ProfileStrength) based on `activeView` store state; sidebar stats update per active view

**Checkpoint**: All three home dashboard user stories (US1–US3) work independently. Toggle switches cleanly for Ritu.

---

## Phase 6: User Story 4 — Riser Rise (Trajectory) Page (Priority: P4)

**Goal**: A Riser visits `/rise` and sees a CSS Flexbox timeline from current role → goal role with 4–6 milestone cards, progress summary, projected LPA uplift, and skills gap analysis tags (resolved via `SKILLS[key].label` — no inline strings).

**Independent Test**: Sign in as `priya@test.lyftrr.com` → `/rise` → verify timeline shows 5 milestone cards (2 unlocked), "2 of 5 milestones completed", projected LPA uplift displayed, skills gap tags render with SKILLS constant labels; handle `/rise` 404 with placeholder text "Your trajectory is being generated".

### Failing Tests (write first, must fail before T066)

- [ ] T063 [P] Write failing component test for `MilestoneCard` (renders name, description, completion % ring, locked badge when `isUnlocked=false`, unlocked badge when `isUnlocked=true`) in `apps/frontend/src/components/rise/__tests__/MilestoneCard.test.tsx`
- [ ] T064 [P] Write failing component test for `TrajectoryTimeline` (renders "2 of 5 milestones completed", estimated time, ROI display, all milestone cards; CSS connecting line element present; empty milestones array renders "Your trajectory is being generated" without crashing) in `apps/frontend/src/components/rise/__tests__/TrajectoryTimeline.test.tsx`
- [ ] T065 [P] Write failing component test for `SkillsGap` (renders "have" tags and "need" tags; asserts rendered tag text equals `SKILLS[key].label` for each key; snapshot asserts no literal skill string appears hardcoded in component) in `apps/frontend/src/components/rise/__tests__/SkillsGap.test.tsx`
- [ ] T066 Write failing RSC integration test for Riser Rise page (fetches `GET /api/rise` with mocked Riser response; renders TrajectoryTimeline + SkillsGap; handles 404 with "Your trajectory is being generated — check back soon" placeholder) in `apps/frontend/src/app/(protected)/rise/__tests__/rise-page-riser.test.tsx`

### Implementation

- [ ] T067 [P] [US4] Create `MilestoneCard` component in `apps/frontend/src/components/rise/MilestoneCard.tsx` — receives `TrajectoryMilestoneData`; renders milestone name, description, completion percentage ring (CSS circle), locked/unlocked state badge; all colours via design tokens (`accent-cyan` for unlocked, `bg-elevated` for locked)
- [ ] T068 [P] [US4] Create `TrajectoryTimeline` component in `apps/frontend/src/components/rise/TrajectoryTimeline.tsx` — receives `CareerTrajectoryData`; CSS Flexbox column layout; pseudo-element vertical connecting line between milestones; renders current role → goal role header; maps milestones to `MilestoneCard`; "X of Y milestones completed" summary; "Projected value: ₹X LPA uplift" display; estimated time to goal
- [ ] T069 [US4] Create `SkillsGap` component in `apps/frontend/src/components/rise/SkillsGap.tsx` — receives `SkillsGapData`; renders two tag groups ("Skills You Have" / "Skills You Need"); resolves each skill key to display label via `SKILLS[key].label` import; no skill name string appears inline in this file
- [ ] T070 [US4] Create `apps/frontend/src/app/(protected)/rise/page.tsx` — async RSC; calls `GET /api/rise` server-side; Riser branch: renders `TrajectoryTimeline` + `SkillsGap`; on HTTP 404: renders "Your trajectory is being generated — check back soon" placeholder (no crash, no blank screen)

**Checkpoint**: User Story 4 complete. Riser Rise page renders timeline and skills gap. 404 handled gracefully.

---

## Phase 7: User Story 5 — Lifter Rise (Legacy Trajectory) Page (Priority: P5)

**Goal**: A Lifter visits `/rise` and sees their Legacy Trajectory: impact goal, progress counter ("47 of 100 Risers helped"), legacy milestone cards, and total value created.

**Independent Test**: Sign in as `arjun@test.lyftrr.com` → `/rise` → verify "47 of 100 Risers helped", 4 legacy milestones (3 completed), Value Created total and this month shown; no career trajectory elements (TrajectoryTimeline, SkillsGap) visible.

### Failing Tests (write first, must fail before T074)

- [ ] T071 [P] Write failing component test for `LegacyProgress` (renders impact goal label, "47 of 100 Risers helped", progress bar at 47%, Value Created total and month in INR) in `apps/frontend/src/components/rise/__tests__/LegacyProgress.test.tsx`
- [ ] T072 [P] Write failing component test for `LegacyMilestones` (renders all legacy milestones; completed milestones show checkmark + completedAt date; pending milestones show open circle state; ordered by orderIndex) in `apps/frontend/src/components/rise/__tests__/LegacyMilestones.test.tsx`
- [ ] T073 Write failing RSC integration test for Lifter Rise page (fetches `GET /api/rise` with mocked Lifter response; renders LegacyProgress + LegacyMilestones; asserts TrajectoryTimeline and SkillsGap are NOT rendered) in `apps/frontend/src/app/(protected)/rise/__tests__/rise-page-lifter.test.tsx`

### Implementation

- [ ] T074 [P] [US5] Create `LegacyProgress` component in `apps/frontend/src/components/rise/LegacyProgress.tsx` — receives `LegacyTrajectoryData`; renders impact goal label, "X of Y Risers helped" with progress bar (currentImpactCount / impactGoalTarget ratio), Value Created total + this month in INR format; uses `accent-gold` token for Lifter theming
- [ ] T075 [P] [US5] Create `LegacyMilestones` component in `apps/frontend/src/components/rise/LegacyMilestones.tsx` — receives `LegacyMilestoneData[]`; renders ordered list with completed (checkmark + completedAt date) and pending (open circle) states; uses design tokens
- [ ] T076 [US5] Extend `apps/frontend/src/app/(protected)/rise/page.tsx` — add Lifter branch: renders `LegacyProgress` + `LegacyMilestones`; asserts no TrajectoryTimeline or SkillsGap rendered in this branch

**Checkpoint**: US4 and US5 both work independently. Priya sees career trajectory; Arjun sees legacy trajectory.

---

## Phase 8: User Story 6 — Dual Rise Page Toggle (Priority: P6)

**Goal**: A Dual user visits `/rise` and can toggle between "Career Trajectory" and "Legacy Trajectory". Toggle defaults to Career. State is session-only (no cross-session persistence).

**Independent Test**: Sign in as `ritu@test.lyftrr.com` → `/rise` → verify "Career Trajectory / Legacy Trajectory" toggle; Career active by default; click "Legacy Trajectory" → LegacyProgress renders; click back → TrajectoryTimeline renders; page reload resets to Career.

### Failing Tests (write first, must fail before T079)

- [ ] T077 [P] Write failing component test for `RiseToggle` ("Career Trajectory" and "Legacy Trajectory" tabs; active tab styled; click calls `setActiveRiseView`; keyboard accessible; ARIA role="tablist") in `apps/frontend/src/components/rise/__tests__/RiseToggle.test.tsx`
- [ ] T078 Write failing RSC integration test for Dual Rise page (renders `RiseToggle`; Career view shows TrajectoryTimeline + SkillsGap; switching to Legacy shows LegacyProgress + LegacyMilestones; toggle state from `view-toggle.store` drives active view; both trajectory datasets pre-fetched) in `apps/frontend/src/app/(protected)/rise/__tests__/rise-page-dual.test.tsx`

### Implementation

- [ ] T079 [US6] Create `RiseToggle` component in `apps/frontend/src/components/rise/RiseToggle.tsx` — "Career Trajectory / Legacy Trajectory" segmented tab control; reads `activeRiseView` from `view-toggle.store`; calls `setActiveRiseView` on click; keyboard and ARIA accessible; uses design tokens for active/inactive states
- [ ] T080 [US6] Extend `apps/frontend/src/app/(protected)/rise/page.tsx` — add Dual branch: renders `RiseToggle` + conditionally renders TrajectoryTimeline + SkillsGap (Career) or LegacyProgress + LegacyMilestones (Legacy) based on `activeRiseView` store state; both trajectory datasets pre-fetched in the RSC

**Checkpoint**: All 6 user stories complete. All three users see correct views on both pages. Dual toggle works on both Home and Rise.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: Accessibility, performance validation, CI static analysis, error boundaries, and coverage.

### Accessibility

- [ ] T081 [P] Add axe-core WCAG 2.1 AA tests for Home page widget components (ProgressCard, ValueUnlockedCard, StreakWidget, TrajectorySummaryWidget, SkillProgressSnapshot, RecommendedMentors, WeeklyActions, CommunityFeed, SkillsInDemand, ValueCreatedOverview, PendingRequests, ProfileStrength, DualViewToggle, UpcomingSession — all pass with no violations) in `apps/frontend/src/app/(protected)/home/__tests__/accessibility.test.tsx`
- [ ] T082 [P] Add axe-core WCAG 2.1 AA tests for Rise page components (MilestoneCard, TrajectoryTimeline, SkillsGap, LegacyProgress, LegacyMilestones, RiseToggle — all pass with no violations) in `apps/frontend/src/app/(protected)/rise/__tests__/accessibility.test.tsx`

### Performance

- [ ] T083 Configure Lighthouse CI for `/home` and `/rise` routes asserting ≥ 95 Performance, Accessibility, Best Practices in `lighthouserc.js` (or `.github/workflows/lighthouse.yml`)

### CI Static Analysis

- [ ] T084 [P] Add CI grep assertion to verify no hardcoded hex values (`#[0-9a-fA-F]{3,6}`) or raw `px` literals in `apps/frontend/src/components/home/` and `apps/frontend/src/components/rise/` — add to `.github/workflows/lint.yml`
- [ ] T085 [P] Add CI grep assertions to verify `SkillsGap.tsx`, `SkillProgressSnapshot.tsx`, and `SkillsInDemand.tsx` only reference `SKILLS[` and never contain inline skill label strings — add to `.github/workflows/lint.yml`
- [ ] T086 [P] Add CI assertion to verify `ValueCreatedOverview.tsx` does not contain the word "earnings" (case-insensitive grep on file source) — add to `.github/workflows/lint.yml`
- [ ] T087 [P] Add CI assertion to verify `WeeklyActions.tsx` does not contain any hardcoded card title strings (grep for the 3 seed card titles confirming absence in component source) — add to `.github/workflows/lint.yml`

### Error Boundaries — Constitution IX

- [ ] T088 [P] Write failing test: `apps/frontend/src/app/(protected)/home/error.tsx` renders "Dashboard unavailable — try again" heading and retry button when page throws (simulated `GET /api/home` rejection) in `apps/frontend/src/app/(protected)/home/__tests__/home-error.test.tsx`
- [ ] T089 [P] Write failing test: `apps/frontend/src/app/(protected)/rise/error.tsx` renders "Your trajectory is unavailable — try again" with retry button on simulated `GET /api/rise` rejection in `apps/frontend/src/app/(protected)/rise/__tests__/rise-error.test.tsx`
- [ ] T090 [P] Implement `apps/frontend/src/app/(protected)/home/error.tsx` — Next.js `'use client'` error boundary; renders "Dashboard unavailable — try again" heading and a retry button calling `reset()`; never blank screen (Constitution IX)
- [ ] T091 [P] Implement `apps/frontend/src/app/(protected)/rise/error.tsx` — Next.js `'use client'` error boundary; renders "Your trajectory is unavailable — try again" with retry button calling `reset()`; never blank screen (Constitution IX)

### Coverage Thresholds — SC-010

- [ ] T092 Configure Vitest coverage thresholds: `coverage.thresholds.lines: 80` in `apps/backend/vitest.config.ts` and `coverage.thresholds.lines: 70` in `apps/frontend/vitest.config.ts` — CI fails if thresholds not met

### Overflow + Nav

- [ ] T093 [P] Add Playwright test asserting no horizontal overflow on `/home` at 375px viewport: `page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)` returns `true` in `apps/frontend/e2e/home-overflow.test.ts`
- [ ] T094 Verify `nav.config.ts` includes route entries for `/home` and `/rise` (Constitution V: config-driven navigation); add entries if absent — must complete before Phase 3 frontend rendering work begins

### Spec 002 Handoff — BecomeLifterPrompt (FR-022 cross-spec dependency)

- [ ] T094a [P] Write failing component test for `BecomeLifterPrompt` integration in `apps/frontend/src/app/(protected)/home/__tests__/become-lifter-prompt.test.tsx` — renders below Recommended Mentors section when `user.userType === 'riser'` and `onboardingComplete === true`; not rendered for Lifter or Both users — MUST FAIL before T094b
- [ ] T094b Import and render `<BecomeLifterPrompt>` (implemented in spec 002 T107 at `apps/frontend/src/components/home/BecomeLifterPrompt.tsx`) in `apps/frontend/src/app/(protected)/home/page.tsx`; conditionally visible below Recommended Mentors section for complete Risers only — T094a must now pass

> **Cross-spec note**: BecomeLifterPrompt component implementation lives in spec 002 (T107). This spec (003) owns only the wiring into the Home Dashboard page. Do not re-implement the component here.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately; T002, T003 parallel with T001
- **Foundational (Phase 2)**: Depends on Phase 1 constants files — **BLOCKS all user story phases**
  - T005–T013 (failing tests) can all run in parallel before any schema work
  - T014–T017 (schema) can run in parallel once Phase 1 is done
  - T018 (drizzle-kit generate) requires T014–T017
  - T019–T020 (types) can run in parallel with T014–T017
  - T021–T022 (services) require T018 + T019–T020
  - T023–T026 (routes + seed) require T021–T022
- **User Story Phases (3–8)**: All depend on Phase 2 completion; US phases can proceed in priority order or in parallel with separate developers
- **Polish (Phase 9)**: Requires all user story phases complete

### User Story Dependencies

| Story | Depends On | Can Parallelize With |
|-------|-----------|---------------------|
| US1 (Riser Home, P1) | Phase 2 complete | US2, US4 (different components/page) |
| US2 (Lifter Home, P2) | Phase 2 complete | US1, US4 (different components/page) |
| US3 (Dual Home, P3) | Phase 2 + US1/US2 components exist | US4, US5 (different page) |
| US4 (Riser Rise, P4) | Phase 2 complete | US1, US2, US5 (different page) |
| US5 (Lifter Rise, P5) | Phase 2 complete | US4 (different components) |
| US6 (Dual Rise, P6) | US4 + US5 components exist; view-toggle store (T060) | — |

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
  T014 profiles.ts (extended columns)
  T015 trajectories.ts (career + milestone tables with career_value_inr)
  T016 trajectories.ts (legacy tables)
  T017 activity-feed.ts (platform-wide feed)
  → After all: T018 drizzle-kit generate

Parallel batch C (types — same file but non-conflicting additions):
  T019 libs/types home schemas (ValueUnlockedCardDataSchema, TrajectorySummaryDataSchema, etc.)
  T020 libs/types rise schemas
```

### Phase 3 — US1 Component Parallelism

```
Parallel batch (all different component files):
  T027 ProgressCard.test.tsx
  T028 ValueUnlockedCard.test.tsx (cumulative, not daily)
  T029 StreakWidget.test.tsx
  T030 TrajectorySummaryWidget.test.tsx
  T031 SkillProgressSnapshot.test.tsx
  T032 RecommendedMentors.test.tsx
  T033 WeeklyActions.test.tsx
  T034 CommunityFeed.test.tsx
  T035 sidebar.test.tsx

After tests fail → parallel implementation batch:
  T037 ProgressCard.tsx
  T038 ValueUnlockedCard.tsx
  T039 StreakWidget.tsx
  T040 TrajectorySummaryWidget.tsx
  T041 SkillProgressSnapshot.tsx
  T042 RecommendedMentors.tsx
  T043 WeeklyActions.tsx
  T044 CommunityFeed.tsx
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001–T004)
2. Complete Phase 2: Foundational (T005–T026) — CRITICAL
3. Complete Phase 3: User Story 1 (T027–T046)
4. **STOP and VALIDATE**: Sign in as Priya → `/home` → verify all Riser widgets; confirm ValueUnlockedCard shows cumulative milestone value; confirm CommunityFeed shows platform-wide events; confirm WeeklyActions reads from API not hardcoded
5. If validated → proceed to US2, US3, US4, US5, US6 in order

### Incremental Delivery

1. Phase 1 + 2 → Backend fully operational for all 3 user types
2. US1 → Riser Home Dashboard (Screen I) functional
3. US2 → Lifter Home Dashboard (Screen J) functional
4. US3 → Dual Home Dashboard functional
5. US4 → Riser Rise page functional
6. US5 → Lifter Rise page functional
7. US6 → Dual Rise toggle functional
8. Phase 9 → Accessibility, Lighthouse, CI checks

---

## Notes

- [P] tasks = different files, no blocking dependencies within the same phase
- Constitution XIV (TDD): all test tasks must be written and confirmed failing BEFORE the corresponding implementation tasks
- `ValueUnlockedCard` computes cumulative milestone-based career value — NOT daily sessions × SESSION_VALUE_INR (T028 regression guard)
- `CommunityFeed` shows platform-wide activity events — NOT user-scoped personal feed (T034, T009 regression guards)
- `WeeklyActions` content comes from seeded API prop — NOT hardcoded in component (T033, T087 regression guards)
- `SkillsGap.tsx`, `SkillProgressSnapshot.tsx`, `SkillsInDemand.tsx` must never contain inline skill strings — T065/T031/T047 component tests verify; T085 CI grep enforces in every PR
- `ValueCreatedOverview.tsx` must never contain the word "earnings" — T048 component test; T086 CI grep enforces
- `view-toggle.store.ts` must NOT use `persist` middleware — toggle state is session-only (FR-023); T057 unit test verifies
- `activityFeed` description field must NOT contain PII email patterns — T009 service test uses regex `/\S+@\S+/` guard
- Lives Impacted / Legacy Score / return rate % are on the Rise page — NOT on Lifter Home (T051 integration test guards)
- All component colours MUST use Tailwind design tokens — T084 CI grep enforces no raw hex in component dirs
