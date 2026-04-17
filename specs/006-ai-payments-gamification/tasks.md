# Tasks: Pulse AI Engine, Matching Algorithm, Career Trajectory AI, Gamification, and Razorpay Payments

**Input**: `specs/006-ai-payments-gamification/` (plan.md, spec.md, data-model.md, contracts/, research.md, quickstart.md)
**Sprint**: 6 | **Date**: 2026-04-17 | **Total Tasks**: 87 (T001–T087)

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[US#]**: Which user story this task belongs to (US1=Gamification, US2=Payments, US3=Subscriptions, US4=Trajectory AI, US5=Matching, US6=Pulse AI)
- **TDD**: Constitution XIV — all test tasks MUST be written FIRST and confirmed FAILING before implementation begins

---

## Phase 1: Setup (npm Packages)

**Purpose**: Install the 3 new backend-only npm packages required by Sprint 6. Zero frontend bundle impact.

- [ ] T001 Add `razorpay`, `@google-cloud/vertexai`, `@google-cloud/pubsub` to `apps/backend/package.json` and run `npm install` from `apps/backend/`

**Checkpoint**: `node_modules/razorpay`, `node_modules/@google-cloud/vertexai`, `node_modules/@google-cloud/pubsub` present in backend

---

## Phase 2: Foundational (DB Schema + Constants + Zod Types + Seed)

**Purpose**: DB migration applied, constants updated, Zod types available, seed data ready. All user story phases depend on this.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### 2a — Drizzle Schema Files (parallel)

- [ ] T002 [P] Create `xp_grants` Drizzle schema with UNIQUE(user_id, action_type, source_entity_id) and index on (user_id, created_at DESC) in `apps/backend/src/db/schema/xp-grants.ts`
- [ ] T003 [P] Create `badges` Drizzle schema with UNIQUE(user_id, badge_type) and index on (user_id) in `apps/backend/src/db/schema/badges.ts`
- [ ] T004 [P] Create `match_scores` Drizzle schema with UNIQUE(riser_id, lifter_id), JSONB breakdown column, and index on (riser_id, score DESC) in `apps/backend/src/db/schema/match-scores.ts`
- [ ] T005 [P] Create `pulse_insights` Drizzle schema with UNIQUE(user_id, insight_type, triggering_event_id), JSONB content column, and index on (user_id, delivered_at DESC) in `apps/backend/src/db/schema/pulse-insights.ts`
- [ ] T006 [P] Create `razorpay_orders` Drizzle schema with UNIQUE(razorpay_order_id), UNIQUE(razorpay_payment_id) for webhook idempotency, and index on (user_id, created_at DESC) in `apps/backend/src/db/schema/razorpay-orders.ts`
- [ ] T007 [P] Create `subscription_records` Drizzle schema with UNIQUE(razorpay_subscription_id) and index on (user_id, status) in `apps/backend/src/db/schema/subscription-records.ts`
- [ ] T008 [P] Update `users` schema to add `plan VARCHAR(10) DEFAULT 'free'` and update `profiles` schema to add `monthly_sessions_used`, `monthly_sessions_reset`, `lifter_level`, `legacy_score`, `return_rate`, `value_created` columns in `apps/backend/src/db/schema/users.ts` and `apps/backend/src/db/schema/profiles.ts`

### 2b — Migration

- [ ] T009 Write Drizzle migration `0006_ai_payments_gamification.ts` that applies all 6 new tables plus 2 ALTER TABLE changes from T002–T008 in `apps/backend/src/db/migrations/0006_ai_payments_gamification.ts`

### 2c — Constants Files (parallel)

- [ ] T010 [P] Create `libs/constants/src/badges.ts` exporting `BADGE_DEFINITIONS` (display metadata), `BADGE_TRIGGERS` (criteria), and `BadgeType` enum for all 10 Riser badges
- [ ] T011 [P] Update `libs/constants/src/xp-levels.ts` to add `STREAK_MULTIPLIERS` ({ 7: 1.2, 21: 1.5 }), `DAILY_XP_CAP = 5`, and `SESSION_COMPLETE_XP = 100` alongside existing `XP_LEVELS` threshold map
- [ ] T012 [P] Create `libs/constants/src/plans.ts` exporting `PLAN_SESSION_LIMITS` ({ free: 1, pro: 5, pro_plus: Infinity }), `PLAN_FEATURES`, and `PlanType` type
- [ ] T013 [P] Create `libs/constants/src/match-weights.ts` exporting `MATCH_SIGNAL_WEIGHTS` with 8 signals: skillMatch=30, experienceRelevance=20, roleProximity=15, industryMatch=10, learningStyle=10, availabilityAlignment=8, engagementLevel=5, trajectorySimilarity=2
- [ ] T014 [P] Create `libs/constants/src/pulse-types.ts` exporting `PULSE_INSIGHT_TYPES` (8 types), `QUIET_HOURS_START = 22`, `QUIET_HOURS_END = 8`, `MAX_DAILY_PUSH = 2`, `MAX_INSIGHTS_PER_REQUEST = 3`

### 2d — Zod Type Files (parallel)

- [ ] T015 [P] Create `libs/types/src/gamification.ts` with Zod schemas for `XpGrant`, `XpStatusResponse`, `BadgeRecord`, `BadgesResponse`, `LifterMetricsResponse` derived from `contracts/gamification-api.ts`
- [ ] T016 [P] Create `libs/types/src/payments.ts` with Zod schemas for `CreateOrderRequest`, `CreateOrderResponse`, `PaymentWebhookPayload`, `PlanCheckResponse`, `CreateSubscriptionRequest`, `BillingHistoryResponse` derived from `contracts/payments-api.ts`
- [ ] T017 [P] Create `libs/types/src/matching.ts` with Zod schemas for `MatchScore`, `MatchScoreBreakdown`, `RecomputeMatchRequest`, `RecomputeMatchResponse`, `ExpertCardMatchExtension` derived from `contracts/matching-api.ts`
- [ ] T018 [P] Create `libs/types/src/pulse.ts` with Zod schemas for `PulseInsight`, `PulseInsightContent`, `PulseInsightsResponse`, `DismissInsightResponse`, `PulseEventPayload` derived from `contracts/pulse-api.ts`
- [ ] T019 [P] Create `libs/types/src/trajectory.ts` with Zod schemas for `TrajectoryMilestone`, `CareerTrajectory`, `TrajectoryResponse`, `RefreshTrajectoryResponse`, `LegacyTrajectory`, `LegacyTrajectoryResponse` derived from `contracts/trajectory-api.ts`

### 2e — Seed Data

- [ ] T020 Create Sprint 6 seed file with 5 users (riser-alex at 490 XP/Starter, riser-priya Pro/21-day streak, lifter-carol 25 sessions/Guide, lifter-james 3 sessions/Mentor, admin-user), pre-seeded XP grants, match scores (riser-alex/carol=87, riser-alex/james=34), one Razorpay order (paid), and two pulse insights (streak_celebration + session_prep) in `apps/backend/src/db/seeds/sprint-6-ai-payments.ts`

**Checkpoint**: Migration applied, constants importable, Zod types pass `tsc --noEmit`, seed data loads without error

---

## Phase 3: User Story 1 — Gamification XP + Badges + Lifter Metrics (Priority: P1) 🎯 MVP

**Goal**: XP grants, level transitions, streak multipliers, badge awards, and Lifter metrics all work correctly and idempotently.

**Independent Test**: Seed riser-alex at 490 XP. Fire session completion event. Verify XP = 590, level = Explorer, `level_up` activity event created, `first_session` badge awarded once. Fire same event again → XP still 590 (idempotent). Verify lifter-carol's `lives_impacted` increments on session completion.

### Tests for US1 — Write FIRST, Confirm FAILING ⚠️

- [ ] T021 [P] [US1] Write FAILING unit tests for `computeXpWithMultiplier(baseXp, streakDays)` (7-day→1.2x, 21-day→1.5x, <7→1.0x) and `checkDailyCap(userId, date, db)` (5 sessions completed → cap true) in `libs/utils/src/__tests__/xp-engine.test.ts`
- [ ] T022 [P] [US1] Write FAILING unit tests for `checkBadgeEligibility(userId, badgeType, stats)` covering all 10 badge types with edge cases (already awarded → false, threshold not met → false, threshold met → true) in `libs/utils/src/__tests__/badge-engine.test.ts`
- [ ] T023 [P] [US1] Write FAILING unit tests for `computeLifterMetrics(sessions, feedback)` covering `lives_impacted` (unique Risers only), `value_created` (sum × 0.85), `return_rate` (Risers with ≥2 sessions / total), `legacy_score` composite formula in `libs/utils/src/__tests__/lifter-metrics.test.ts`
- [ ] T024 [P] [US1] Write FAILING integration tests for `GET /api/gamification/xp` (returns xpTotal, currentLevel, recentGrants), `GET /api/gamification/badges` (returns earned badge array), `GET /api/gamification/lifter-metrics` (returns Lifter-only metrics; 403 for Riser caller) in `apps/backend/src/routes/__tests__/gamification.test.ts`

### Implementation for US1

- [ ] T025 [P] [US1] Implement `computeXpWithMultiplier(baseXp, streakDays): number` (pure — no I/O) and `checkDailyCap(userId, date, db): Promise<boolean>` (async DB helper — not pure; queries xp_grants table) in `libs/utils/src/xp-engine.ts`
- [ ] T026 [P] [US1] Implement `checkBadgeEligibility(userId, badgeType, stats): boolean` pure function using `BADGE_TRIGGERS` from constants in `libs/utils/src/badge-engine.ts`
- [ ] T027 [P] [US1] Implement `computeLifterMetrics(sessions, feedback): LifterMetrics` pure function using `SESSION_VALUE_INR` constant from `libs/constants/session-value.ts` in `libs/utils/src/lifter-metrics.ts`
- [ ] T028 [US1] Implement `xp-grant` BullMQ job handler: check daily cap, compute multiplier, `INSERT INTO xp_grants ON CONFLICT DO NOTHING`, check level threshold, enqueue `badge-check` job, write `level_up` to `activity_feed` on level up in `apps/backend/src/jobs/xp-grant.ts`
- [ ] T029 [US1] Implement `badge-check` BullMQ job handler: fetch user stats, call `checkBadgeEligibility` for each of 10 badge types, `INSERT INTO badges ON CONFLICT DO NOTHING`, write `badge_earned` to `activity_feed` in `apps/backend/src/jobs/badge-check.ts`
- [ ] T030 [US1] Implement `xp.service.ts` — `grantXp(userId, actionType, sourceEntityId)` (enqueues xp-grant job) and `getCurrentXpState(userId)` (queries xp_grants, computes totals, returns XpStatusResponse) in `apps/backend/src/services/xp.service.ts`
- [ ] T031 [US1] Implement `badge.service.ts` — `checkAndAwardBadges(userId)` and `getUserBadges(userId)` querying `badges` table in `apps/backend/src/services/badge.service.ts`
- [ ] T032 [US1] Implement `lifter-metrics.service.ts` — `recomputeLifterMetrics(lifterId)` (queries sessions + feedback, calls `computeLifterMetrics`, updates `profiles` row, recomputes `lifter_level` from session count) in `apps/backend/src/services/lifter-metrics.service.ts`
- [ ] T033 [US1] Implement `GET /api/gamification/xp` (Riser and Dual users; 403 for Lifter-only), `GET /api/gamification/badges` (Riser and Dual users; 403 for Lifter-only), `GET /api/gamification/lifter-metrics` (Lifter and Dual users; 403 for Riser-only) with rate limiting (100 req/min general) and Zod response validation in `apps/backend/src/routes/gamification.ts`
- [ ] T034 [P] [US1] Create `XpProgressBar.tsx` — renders XP bar with current/next threshold values, level name, `accent-cyan` token, animates on XP change in `apps/frontend/src/components/gamification/XpProgressBar.tsx`
- [ ] T035 [P] [US1] Create `LevelBadge.tsx` — renders level name chip using `accent-cyan` design token, accepts `level: string` prop in `apps/frontend/src/components/gamification/LevelBadge.tsx`
- [ ] T036 [US1] Update `BadgeShelf.tsx` to load earned badges from `GET /api/gamification/badges` via React Query instead of static props; show loading skeleton during fetch in `apps/frontend/src/components/gamification/BadgeShelf.tsx`
- [ ] T037 [US1] Update Home page Progress Card to render `<XpProgressBar>` and `<LevelBadge>` using data from `GET /api/gamification/xp` in `apps/frontend/src/app/(app)/home/page.tsx`

**Checkpoint**: US1 fully functional — XP grants idempotent, level-ups fire, badges dedup, Lifter metrics recompute, Home XP bar renders live data

---

## Phase 4: User Story 2 — Riser Pays for a Session via Razorpay (Priority: P2)

**Goal**: Full payment flow operational — order create → checkout opens → HMAC webhook → session PENDING → audit log.

**Independent Test**: Click "Submit Request" on booking confirmation. Verify Razorpay order created (ID stored in DB). Complete payment in Razorpay test mode. Verify session status = PENDING, `payment_success` in audit_logs. Send same webhook again → session not duplicated.

### Tests for US2 — Write FIRST, Confirm FAILING ⚠️

- [ ] T038 [P] [US2] Write FAILING unit tests for `createOrder()` (returns razorpay_order_id), `handlePaymentWebhook()` HMAC validation (valid sig → processes, invalid sig → throws 400), `sendReceiptEmail()` (calls Postmark with correct template data) in `apps/backend/src/services/__tests__/payment.service.test.ts`
- [ ] T039 [P] [US2] Write FAILING integration tests for `POST /api/payments/create-order` (201 + order ID), `POST /api/payments/webhook` (200 on valid HMAC within < 5000ms assertion for SC-003, 400 on invalid HMAC, idempotent on duplicate webhook), `GET /api/payments/status/:orderId` (200 + order status on valid orderId, 404 on unknown orderId), `GET /api/payments/plan-check` (allowed=true when under quota, allowed=false when over quota) in `apps/backend/src/routes/__tests__/payments.test.ts`

### Implementation for US2

- [ ] T040 [US2] Implement `checkPlanQuota` middleware: read `users.plan` and `profiles.monthly_sessions_used`, compare against `PLAN_SESSION_LIMITS`, return 402 + upgrade message if exceeded in `apps/backend/src/middleware/check-plan-quota.ts`
- [ ] T041 [US2] Implement `payment.service.ts` — `createOrder(userId, bookingRef)` (Razorpay SDK createOrder, stores in `razorpay_orders`, writes `payment_initiated` audit log), `handlePaymentWebhook(rawBody, signature)` (HMAC validation via crypto.createHmac, updates order status, creates session row with PENDING status, writes `payment_success`/`payment_failure` audit log, enqueues receipt email), `sendReceiptEmail(userId, orderId)` (Postmark HTML template) in `apps/backend/src/services/payment.service.ts`
- [ ] T042 [US2] Implement `POST /api/payments/create-order` (rate-limited 10/min, Zod validate body, calls payment.service.createOrder), `POST /api/payments/webhook` (uses `express.raw({ type: 'application/json' })` for HMAC — raw body required, NOT express.json), `GET /api/payments/status/:orderId`, `GET /api/payments/plan-check` in `apps/backend/src/routes/payments.ts`
- [ ] T043 [US2] Apply `checkPlanQuota` middleware to `POST /api/sessions` route so session creation is gated behind quota check in `apps/backend/src/routes/sessions.ts`
- [ ] T044 [US2] Create `RazorpayCheckout.tsx` — loads Razorpay CDN script (`script.src = 'https://checkout.razorpay.com/v1/checkout.js'`), opens checkout modal with `key`, `order_id`, `amount`, `currency`, `handler` callback that calls `GET /api/payments/status` on success in `apps/frontend/src/components/payments/RazorpayCheckout.tsx`
- [ ] T045 [US2] Update `BookingStep4Confirm.tsx` — on "Submit Request" click: call `POST /api/payments/create-order`, then render `<RazorpayCheckout>` with returned order ID; on payment failure show "Payment failed — try again" with preserved booking data; on checkout open failure reuse existing order ID in `apps/frontend/src/components/sessions/BookingStep4Confirm.tsx`

**Checkpoint**: US2 fully functional — Razorpay checkout opens, webhook validated with HMAC, session created PENDING only on success, audit log entries written

---

## Phase 5: User Story 3 — Subscription Plans + Billing (Priority: P3)

**Goal**: Plan upgrades via Razorpay Subscriptions; quota enforcement per plan; billing history page.

**Independent Test**: Sign in as Free Riser. Attempt 2nd session booking this month → blocked with upgrade prompt. Upgrade to Pro via Razorpay test subscription. Verify `users.plan = 'pro'`, `subscription_created` in audit_logs, 5-session limit now applies.

### Tests for US3 — Write FIRST, Confirm FAILING ⚠️

- [ ] T046 [P] [US3] Write FAILING unit tests for `createSubscription()`, `cancelSubscription()`, `handleSubscriptionWebhook()` (updates users.plan, writes audit log), `resetMonthlyQuota()` (resets monthly_sessions_used to 0) in `apps/backend/src/services/__tests__/subscription.service.test.ts`
- [ ] T047 [P] [US3] Write FAILING integration tests for `POST /api/payments/subscription/create` (201 + subscription ID), `GET /api/payments/subscription` (returns plan + limits), `GET /api/payments/billing-history` (returns events array) in `apps/backend/src/routes/__tests__/subscription.test.ts`

### Implementation for US3

- [ ] T048 [US3] Implement `subscription.service.ts` — `createSubscription(userId, plan)` (Razorpay Subscriptions API, stores in `subscription_records`, writes `subscription_created` audit log), `cancelSubscription(userId)` (writes `subscription_cancelled` audit log, plan reverts at period end), `handleSubscriptionWebhook(payload)` (updates `users.plan` and `subscription_records.status`), `getSubscriptionStatus(userId)`, `getBillingHistory(userId)` in `apps/backend/src/services/subscription.service.ts`
- [ ] T049 [US3] Implement `monthly-quota-reset` BullMQ job: idempotency key `quota-reset:${year}-${month}`, uses Drizzle ORM `db.update(profiles).set({ monthly_sessions_used: 0, monthly_sessions_reset: new Date() })` to reset all users, max 3 retries, dead-letter on exhaustion; register cron expression `0 0 1 * *` (1st of month 00:00 IST) in `apps/backend/src/workers/billing.worker.ts` in `apps/backend/src/jobs/monthly-quota-reset.ts`
- [ ] T050 [US3] Add subscription endpoints to payments routes: `POST /api/payments/subscription/create`, `POST /api/payments/subscription/cancel`, `GET /api/payments/subscription`, `GET /api/payments/billing-history` with Zod request validation in `apps/backend/src/routes/payments.ts`
- [ ] T051 [P] [US3] Create `PlanUpgradeModal.tsx` — shown when `plan-check` returns `allowed=false`; displays current plan, limit, upgrade CTA buttons for Pro and Pro+; opens Razorpay subscription checkout on click in `apps/frontend/src/components/payments/PlanUpgradeModal.tsx`
- [ ] T052 [P] [US3] Create `BillingHistoryList.tsx` — renders list of billing events from `GET /api/payments/billing-history` with date, description, amount, status badge; empty state for no history in `apps/frontend/src/components/payments/BillingHistoryList.tsx`
- [ ] T053 [US3] Create `apps/frontend/src/app/(app)/settings/billing/page.tsx` — Plan & Billing settings page showing: current plan badge, session usage (`sessionsUsed / sessionLimit`), upgrade/downgrade CTAs, `<BillingHistoryList>`, accessible at `/settings/billing`

**Checkpoint**: US3 fully functional — plan upgrade visible immediately, quota enforced, billing history shows all events

---

## Phase 6: User Story 4 — Career Trajectory AI Generation (Priority: P4)

**Goal**: Gemini 2.5 Pro generates 4–6 career milestones; stored in DB; Rise page shows AI data instead of static stubs. Lifter Legacy Trajectory also generated.

**Independent Test**: Seed a Riser with current role "Product Manager", goal "VP Product", 5yr, fintech. Trigger `GET /api/trajectory`. Verify `status = 'generating'` returned immediately. Poll until `status = 'ready'` (within 60s). Verify 4–6 `trajectory_milestones` rows in DB each with name, description, estimated_months, skills_to_develop, rationale.

### Tests for US4 — Write FIRST, Confirm FAILING ⚠️

- [ ] T054 [P] [US4] Write FAILING unit tests for `buildTrajectoryPrompt(profile)` (returns string containing currentRole, goalRole, skills) and `buildLegacyPrompt(lifterProfile)` (returns string containing expertise areas, impact goal) in `libs/utils/src/__tests__/trajectory-prompt.test.ts`
- [ ] T055 [P] [US4] Write FAILING integration tests for `GET /api/trajectory` (triggers generation if none exists → status=generating; returns existing if status=ready), `POST /api/trajectory/refresh` (returns jobId, previousTrajectoryArchived=true), `GET /api/trajectory/legacy` (404 for Riser; returns legacy milestones for Lifter) in `apps/backend/src/routes/__tests__/trajectory.test.ts`

### Implementation for US4

- [ ] T056 [P] [US4] Implement `buildTrajectoryPrompt(profile: RiserProfile): string` and `buildLegacyPrompt(lifterProfile: LifterProfile): string` pure prompt builders with `responseMimeType: 'application/json'` instruction included in `libs/utils/src/trajectory-prompt.ts`
- [ ] T057 [US4] Implement `trajectory.service.ts` — `generateTrajectory(userId)` (calls Vertex AI `generateContent()`, validates JSON response against `TrajectoryMilestone[]` Zod schema, stores in `trajectory_milestones`, handles Gemini failures silently per Constitution VIII), `getActiveTrajectory(userId)` (returns active or null), `refreshTrajectory(userId)` (archives old, creates new) in `apps/backend/src/services/trajectory.service.ts`
- [ ] T058 [US4] Implement `GET /api/trajectory` (triggers async generation if no trajectory exists, returns `{ status: 'generating' }` immediately; returns existing trajectory if status=ready; rate-limited 10/min), `POST /api/trajectory/refresh` (rate-limited: Free/Pro = 1 per 30 days, Pro+ = unlimited), `GET /api/trajectory/legacy` (Lifter only; triggers generation if none) in `apps/backend/src/routes/trajectory.ts`
- [ ] T059 [P] [US4] Create `TrajectoryGenerating.tsx` — animated skeleton component with progress indicator shown during AI generation (500ms render target); uses `bg-card` and `rounded-card` design tokens; no blank screen in `apps/frontend/src/components/trajectory/TrajectoryGenerating.tsx`
- [ ] T060 [P] [US4] Create `useTrajectoryPolling.ts` — polls `GET /api/trajectory` every 5 seconds while `trajectory.status === 'generating'`; stops polling when `status === 'ready'` or `status === 'failed'`; returns `{ trajectory, isGenerating, error }` in `apps/frontend/src/hooks/useTrajectoryPolling.ts`
- [ ] T061 [US4] Update `apps/frontend/src/app/(app)/rise/page.tsx` to: use `useTrajectoryPolling` hook, show `<TrajectoryGenerating>` skeleton during generation, render `TrajectoryMilestoneCard` for each AI-generated milestone including `rationale` sentence, handle Lifter view with `LegacyTrajectory` data

**Checkpoint**: US4 fully functional — Rise page shows AI milestones, skeleton shown during generation, Gemini failures do not blank screen, Legacy Trajectory generates for Lifters

---

## Phase 7: User Story 5 — Real 8-Signal Matching Algorithm (Priority: P5)

**Goal**: `computeMatchScore()` upgraded to 8 signals; Redis-cached (TTL 25h); nightly BullMQ batch; Connect page serves real scores in <200ms.

**Independent Test**: Seed a Riser (goal=Engineering Manager, skills=leadership+system design) and a Lifter (expertise=engineering management+system design). Verify match score ≥ 80. Seed another Lifter with no skill overlap → score ≤ 20. Second `GET /api/connect/experts` call served from Redis in <200ms.

### Tests for US5 — Write FIRST, Confirm FAILING ⚠️

- [ ] T062 [P] [US5] Write FAILING unit tests for updated 8-signal `computeMatchScore()`: verify each signal contributes correct weight, `jaccardSimilarity()` returns 0 for disjoint sets and 1 for identical sets, incomplete profile returns score=50 in `libs/utils/src/__tests__/match-score.test.ts`
- [ ] T063 [P] [US5] Write FAILING integration tests for `POST /api/matching/recompute` (enqueues jobs, returns jobsEnqueued count), `GET /api/connect/experts?sort=best_match` (returns matchScore+matchBreakdown on each card, sorted by score desc, <200ms on cache hit) in `apps/backend/src/routes/__tests__/matching.test.ts`

### Implementation for US5

- [ ] T064 [US5] Update `libs/utils/src/match-score.ts` — extend `computeMatchScore()` from 5 to 8 signals using `MATCH_SIGNAL_WEIGHTS` from `libs/constants/match-weights.ts`; add `jaccardSimilarity(setA: string[], setB: string[]): number` helper for trajectory signal; return `MatchScore` with full breakdown; incomplete profile guard returns `{ score: 50, profileIncomplete: true }`
- [ ] T065 [US5] Implement `matching.service.ts` — `computeAndCacheScore(riserId, lifterId)` (computes score, writes to `match_scores` table, sets Redis key `match:${riserId}:${lifterId}` TTL 25h), `getCachedScore(riserId, lifterId)` (Redis-first, DB fallback, synchronous compute on miss), `triggerRecompute(riserId, triggeredBy)` (enqueues match-score-pair jobs) in `apps/backend/src/services/matching.service.ts`
- [ ] T066 [US5] Implement `match-score-nightly` BullMQ job: idempotency key `nightly:${date}`, queries all (riser_id, lifter_id) pairs via Drizzle ORM, fans out one `match-score-pair` job per pair, max 3 retries, dead-letter on exhaustion; register cron expression `30 20 * * *` (2:00AM IST = 20:30 UTC) in `apps/backend/src/workers/matching.worker.ts` in `apps/backend/src/jobs/match-score-nightly.ts`
- [ ] T067 [US5] Implement `match-score-pair` BullMQ job: idempotency key `pair:${riserId}:${lifterId}:${date}`, calls `matching.service.computeAndCacheScore()`, logs job ID + pair IDs (no PII) in `apps/backend/src/jobs/match-score-pair.ts`
- [ ] T068 [US5] Implement `POST /api/matching/recompute` — rate-limited 5 req/min, Zod validate `RecomputeMatchRequest`, calls `matching.service.triggerRecompute()`, returns `{ jobsEnqueued, estimatedCompletionMs }` in `apps/backend/src/routes/matching.ts`
- [ ] T069 [US5] Update `GET /api/connect/experts` in `apps/backend/src/routes/connect.ts` to call `matching.service.getCachedScore()` for each Lifter in the result set and include `matchScore`, `matchBreakdown`, `profileIncomplete`, `incompleteMessage` on each expert card; sort by score when `?sort=best_match`

**Checkpoint**: US5 fully functional — Connect page shows real scores, cache hit <200ms, nightly job fans out correctly, incomplete profile shows score=50 with prompt

---

## Phase 8: User Story 6 — Pulse AI Engine (Priority: P6)

**Goal**: Gemini generates ≤3 contextual insights per Home page load; replaces Priority Actions static section; Pub/Sub events trigger delivery; quiet hours and daily cap enforced.

**Independent Test**: Seed riser-alex with a session tomorrow (streak_celebration + session_prep insights pre-seeded). Visit `GET /api/pulse/insights`. Verify ≤3 insight cards, each with `rationale` sentence. Dismiss one insight. Verify it no longer appears. Mock time to 10:30PM IST → push notification held, in-page insight still shown.

### Tests for US6 — Write FIRST, Confirm FAILING ⚠️

- [ ] T070 [P] [US6] Write FAILING unit tests for `pulse.service.ts` quiet hours logic (`isQuietHours(timezone, time)` returns true inside 10PM–8AM), daily push cap enforcement (`getDailyPushCount(userId, date, db)` returns correct count), and insight idempotency (same `user_id+insight_type+triggering_event_id` not re-inserted) in `apps/backend/src/services/__tests__/pulse.service.test.ts`
- [ ] T071 [P] [US6] Write FAILING integration tests for `GET /api/pulse/insights` (returns ≤3 active insights; 10 req/min limit), `POST /api/pulse/insights/:id/dismiss` (sets dismissedAt, returns DismissInsightResponse), `POST /api/pulse/events` (200 on valid OIDC token, 401 on missing/invalid token, enqueues pulse-deliver job) in `apps/backend/src/routes/__tests__/pulse.test.ts`

### Implementation for US6

- [ ] T072 [US6] Implement `pulse.service.ts` — `generateInsights(userId, triggerEvent)` (calls Vertex AI Gemini 2.5 Pro, validates response against PulseInsight Zod schema, checks quiet hours, enforces 3-card cap, `INSERT INTO pulse_insights ON CONFLICT DO NOTHING`), `getActiveInsights(userId)` (returns ≤3 non-dismissed insights ordered by delivered_at DESC), `dismissInsight(userId, insightId)` (sets dismissed_at) in `apps/backend/src/services/pulse.service.ts`
- [ ] T073 [US6] Implement `pulse-deliver` BullMQ job: idempotency key `${userId}:${insightType}:${triggeringEventId}`, calls `pulse.service.generateInsights()`, logs job ID + entity IDs (no PII), max 3 retries with exponential backoff, dead-letter queue on exhaustion in `apps/backend/src/jobs/pulse-deliver.ts`
- [ ] T074 [US6] Implement `GET /api/pulse/insights` (rate-limited 10/min, returns PulseInsightsResponse with ≤3 insights and `fromCache` flag), `POST /api/pulse/insights/:id/dismiss` (Zod validate, returns DismissInsightResponse), `POST /api/pulse/events` (validates OIDC Authorization header, Zod validate PulseEventPayload, enqueues pulse-deliver job) in `apps/backend/src/routes/pulse.ts`
- [ ] T075 [US6] Add Pub/Sub `topic.publish()` calls to existing services: publish `session.completed` event in `apps/backend/src/services/session.service.ts` when session transitions to COMPLETED; publish `streak.milestone` in `apps/backend/src/services/xp.service.ts` when streak hits 7 or 21 days; publish `profile.updated` in `apps/backend/src/services/profile.service.ts` on profile save
- [ ] T076 [P] [US6] Create `PulseInsightsPanel.tsx` — renders ≤3 insight cards each with icon (by `insightType`), title, description, rationale sentence (italic), CTA button linking to `ctaUrl`, dismiss (×) button; empty state when no insights; uses `bg-card` and `accent-cyan` tokens in `apps/frontend/src/components/pulse/PulseInsightsPanel.tsx`
- [ ] T077 [P] [US6] Create `usePulseInsights.ts` hook — fetches `GET /api/pulse/insights` with React Query on Home page mount; calls dismiss endpoint on user action; invalidates cache to re-fetch; returns `{ insights, isLoading, dismiss }` in `apps/frontend/src/hooks/usePulseInsights.ts`
- [ ] T078 [US6] Update `apps/frontend/src/app/(app)/home/page.tsx` — replace static "Priority Actions" section with `<PulseInsightsPanel>` using `usePulseInsights` hook; rename section heading to "Pulse Insights"; show skeleton loader while `isLoading`; Gemini failures result in empty panel (no error shown to user)

**Checkpoint**: US6 fully functional — Home page shows ≤3 AI insights, dismiss works, quiet hours hold push notifications, Gemini failures are silent

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: Lighthouse ≥95 on all new/updated pages, bundle verification, rate limit checks, PII audit, coverage gate, smoke tests.

- [ ] T079 Run Lighthouse audit on `/settings/billing` (new), `/home` (updated PulseInsightsPanel + XP bar), `/rise` (updated AI trajectory), `/connect` (updated match scores); fix all issues until Performance ≥ 95, Accessibility ≥ 95, Best Practices ≥ 95 on all four pages
- [ ] T080 [P] Run `@next/bundle-analyzer` on `apps/frontend/next.config.ts` to verify `razorpay`, `@google-cloud/vertexai`, `@google-cloud/pubsub` are NOT included in any frontend bundle (zero client-side bundle impact for Constitution IV)
- [ ] T081 [P] Write rate limit verification tests for all 5 new route groups: Pulse insights (10/min → 429 + Retry-After), matching recompute (5/min), payment create-order (10/min), trajectory refresh (1/30 days for Free/Pro), general gamification (100/min); verify all return HTTP 429 with `Retry-After` header in `apps/backend/src/routes/__tests__/rate-limits.test.ts`
- [ ] T082 [P] PII audit: grep all 6 BullMQ job files (`xp-grant.ts`, `badge-check.ts`, `match-score-nightly.ts`, `match-score-pair.ts`, `pulse-deliver.ts`, `monthly-quota-reset.ts`) and all service log statements for PII strings (name, email, phone); verify no PII in job payloads (only entity IDs); document audit result
- [ ] T083 Run Vitest coverage report; verify ≥80% line coverage on `xp-engine.ts`, `badge-engine.ts`, `lifter-metrics.ts`, `match-score.ts`, `payment.service.ts` (webhook handler), `pulse.service.ts`; verify ≥70% on `useTrajectoryPolling.ts` and `usePulseInsights.ts`; fix gaps until thresholds met
- [ ] T084 Run all 6 smoke test scenarios from `specs/006-ai-payments-gamification/quickstart.md` against fresh seeded environment (US1–US6 scenarios including idempotency re-runs and Gemini failure fallback); all must pass green; assert Razorpay checkout opens < 3s (SC-002)
- [ ] T085 Wire XP grant triggers into existing Sprint 5 services: call `xp.service.grantXp({ userId, actionType: 'session_complete', sourceEntityId: sessionId })` in `apps/backend/src/services/session.service.ts` on COMPLETED status transition; call with `actionType: 'feedback_received'` in feedback submission handler; call with `actionType: 'profile_update'` in `apps/backend/src/services/profile.service.ts` on save — satisfies FR-028 event wiring
- [ ] T086 Wire automatic match recompute triggers: call `matching.service.triggerRecompute({ triggeredBy: 'profile_update', riserId })` in `apps/backend/src/services/profile.service.ts` on profile save; call with `triggeredBy: 'session_complete'` in `session.service.ts` on COMPLETED transition — satisfies FR-035 "within 5 minutes" automatic recompute requirement
- [ ] T087 Add refund webhook handler and `refund_issued` audit log: handle `payment.refunded` event in `apps/backend/src/routes/payments/webhook.handler.ts`; validate HMAC before processing; write `audit_log` entry `{ event: 'refund_issued', userId, orderId, amount, timestamp }`; add integration test asserting `refund_issued` row created in `audit_logs` on valid webhook — satisfies Constitution VIII mandatory audit event


**Checkpoint**: All Definition of Done items verified ✅

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — start immediately
- **Phase 2 (Foundational)**: Depends on Phase 1 — **BLOCKS all user story phases**
- **Phases 3–8 (User Stories)**: All depend on Phase 2 completion
  - US1 (Phase 3) is foundational for US2 (payments hook into XP events) but can be tested independently
  - US2 (Phase 4) and US3 (Phase 5): Phase 5 depends on Phase 4's `payment.service.ts`
  - US4, US5, US6 (Phases 6–8): independent of each other; all can start after Phase 2
- **Phase 9 (Polish)**: Depends on all 6 user story phases complete

### User Story Dependencies

- **US1 (P1)**: Can start after Phase 2 — no dependencies on other stories
- **US2 (P2)**: Can start after Phase 2 — uses XP event hook; `checkPlanQuota` is new middleware
- **US3 (P3)**: Depends on US2's `payment.service.ts` existing (subscription is an extension of payments)
- **US4 (P4)**: Can start after Phase 2 — independent of US1–US3
- **US5 (P5)**: Can start after Phase 2 — independent of US1–US4
- **US6 (P6)**: Can start after Phase 2 — depends on existing Sprint 5 `session.service.ts` and `profile.service.ts` for Pub/Sub publish hooks (T075)

### Within Each User Story

- All test tasks (`[P]` marked) MUST be written first and confirmed FAILING before any implementation
- Utils/pure functions (libs/utils) before services
- Services before routes
- Backend routes before frontend components
- Core implementation before Pub/Sub integration hooks

---

## Parallel Execution Examples

### Phase 2 (Foundational) — Maximum Parallelism

```bash
# All schema files in parallel (T002–T008):
Task: "Create xp-grants Drizzle schema in apps/backend/src/db/schema/xp-grants.ts"
Task: "Create badges Drizzle schema in apps/backend/src/db/schema/badges.ts"
Task: "Create match-scores Drizzle schema in apps/backend/src/db/schema/match-scores.ts"
Task: "Create pulse-insights Drizzle schema in apps/backend/src/db/schema/pulse-insights.ts"
Task: "Create razorpay-orders Drizzle schema in apps/backend/src/db/schema/razorpay-orders.ts"
Task: "Create subscription-records Drizzle schema in apps/backend/src/db/schema/subscription-records.ts"
Task: "Update users+profiles schema files"

# Then: T009 (migration) after all schema files complete

# All constants + Zod types in parallel (T010–T019):
Task: "Create badges.ts constants"
Task: "Update xp-levels.ts"
Task: "Create plans.ts constants"
...
```

### Phase 3 (US1) — TDD Parallel

```bash
# All US1 tests in parallel (must FAIL first):
Task: "Write FAILING unit tests for xp-engine in libs/utils/src/__tests__/xp-engine.test.ts"
Task: "Write FAILING unit tests for badge-engine in libs/utils/src/__tests__/badge-engine.test.ts"
Task: "Write FAILING unit tests for lifter-metrics in libs/utils/src/__tests__/lifter-metrics.test.ts"
Task: "Write FAILING integration tests for gamification routes"

# Then all utils implementations in parallel (T025–T027):
Task: "Implement xp-engine.ts pure functions"
Task: "Implement badge-engine.ts pure function"
Task: "Implement lifter-metrics.ts pure function"
```

---

## Implementation Strategy

### MVP First (US1 + US2 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: US1 — Gamification XP + Badges + Lifter Metrics
4. Complete Phase 4: US2 — Razorpay Session Payments
5. **STOP and VALIDATE**: XP, badges, and payments working end-to-end
6. Deploy/demo MVP

### Full Sprint 6 Delivery

1. Setup → Foundational → US1 → US2 (MVP)
2. US3 (subscriptions, depends on US2)
3. US4, US5, US6 in parallel (independent)
4. Polish

### Parallel Team Strategy (4 developers)

1. All complete Phase 1 + Phase 2 together
2. Once Foundational is done:
   - Dev A: US1 (Gamification — most complex)
   - Dev B: US2 + US3 (Payments + Subscriptions — sequential)
   - Dev C: US4 + US5 (Trajectory AI + Matching — sequential)
   - Dev D: US6 (Pulse AI — independent)
3. All converge on Phase 9 (Polish)

---

## Notes

- All `[P]` tasks touch different files — no write conflicts
- Constitution XIV (TDD): test task IDs within each phase are strictly lower than their implementation counterparts — write tests, confirm FAILING, then implement
- `POST /api/payments/webhook` MUST use `express.raw({ type: 'application/json' })` — NOT `express.json()` — raw body required for HMAC validation
- Match score Redis key `match:${riserId}:${lifterId}` TTL is 25 hours (not 24) to survive nightly batch timing drift
- `INSERT ... ON CONFLICT DO NOTHING` is the idempotency mechanism for `xp_grants`, `badges`, `pulse_insights` — no application-level check needed (race-condition safe)
- Gemini failures in T057 (trajectory) and T072 (pulse) MUST be silent to users per Constitution VIII — log for retry, never surface error UI
- Commit after each phase checkpoint
