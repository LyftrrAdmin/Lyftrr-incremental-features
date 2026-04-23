# Tasks: Pulse AI Engine, Matching Algorithm, Career Trajectory AI, Gamification, and Razorpay Payments

**Input**: `specs/006-ai-payments-gamification/` (plan.md, spec.md, data-model.md, contracts/, research.md, quickstart.md)
**Sprint**: 6 | **Updated**: 2026-04-23 (v2 reconciliation — Track C: added Story 7 Trajectory Notifications, Phase 10 T113–T121, FR-045a/b, FR-046–FR-050; Types 2 & 3 confirmed deferred to PI 3)

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no shared in-flight state)
- **[US#]**: User story label — US1=Gamification, US2=Payments, US3=Subscriptions, US4=Trajectory AI, US5=Matching, US6=Pulse AI, US7=Trajectory Notifications
- **TDD**: Constitution XIV — test tasks MUST be written and confirmed FAILING before implementation begins

---

## Phase 1: Setup (npm Packages)

**Purpose**: Install the 3 new backend-only npm packages. Zero frontend bundle impact (Constitution IV).

- [ ] T001 Add `razorpay`, `@google-cloud/vertexai`, `@google-cloud/pubsub` to `apps/backend/package.json` and run `npm install` from `apps/backend/`
- [ ] T002 [P] Add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `VERTEX_AI_PROJECT`, `PUBSUB_TOPIC_PULSE` to `apps/backend/src/config/env.ts` (GCP Secret Manager in prod, `.env` in dev)

**Checkpoint**: `node_modules/razorpay`, `node_modules/@google-cloud/vertexai`, `node_modules/@google-cloud/pubsub` present in backend

---

## Phase 2: Foundation (DB Schema + Constants + Zod Types + Seed)

**Purpose**: DB migration applied, constants updated, Zod types available, seed data ready. All user story phases depend on this.

**⚠️ CRITICAL**: No user story work can begin until T026 (migration applied) is complete.

### 2a — Drizzle Schema Files (parallel group)

- [ ] T003 [P] Create `apps/backend/src/db/schema/plans.ts` — Drizzle schema for `plans` table: `slug VARCHAR(20) PK`, `display_name`, `price_inr`, `session_limit INTEGER NULL` (null = unlimited), `features JSONB`, `is_active BOOLEAN`; this is the FK target for `users.plan` and `subscription_records.plan`
- [ ] T004 [P] Create `apps/backend/src/db/schema/xp-grants.ts` — UNIQUE(user_id, action_type, source_entity_id); index on (user_id, created_at DESC)
- [ ] T005 [P] Create `apps/backend/src/db/schema/badges.ts` — UNIQUE(user_id, badge_type); index on (user_id)
- [ ] T006 [P] Create `apps/backend/src/db/schema/match-scores.ts` — UNIQUE(riser_id, lifter_id); JSONB `breakdown`; index on (riser_id, score DESC)
- [ ] T007 [P] Create `apps/backend/src/db/schema/pulse-insights.ts` — UNIQUE(user_id, insight_type, triggering_event_id); JSONB `content`; index on (user_id, delivered_at DESC)
- [ ] T008 [P] Create `apps/backend/src/db/schema/razorpay-orders.ts` — includes `terms_accepted BOOLEAN NOT NULL DEFAULT false` (DPDPA), `promo_code VARCHAR(50)`, `discount_paise INTEGER NOT NULL DEFAULT 0`; UNIQUE(razorpay_order_id); UNIQUE(razorpay_payment_id) for webhook idempotency
- [ ] T009 [P] Create `apps/backend/src/db/schema/subscription-records.ts` — `plan VARCHAR(20) FK → plans.slug`; `guarantee_start_at TIMESTAMPTZ` (set on first successful payment); UNIQUE(razorpay_subscription_id); index on (user_id, status)
- [ ] T010 [P] Create `apps/backend/src/db/schema/trajectory-path-options.ts` — `generation_id UUID` (groups 3–4 options); `effort_level VARCHAR(10)` CHECK IN ('low','medium','high'); `is_selected BOOLEAN NOT NULL DEFAULT false`; index on (riser_id, generation_id)
- [ ] T011 [P] Create `apps/backend/src/db/schema/promo-codes.ts` — `code VARCHAR(50) PK`, `discount_pct INTEGER`, `max_uses INTEGER`, `uses_count INTEGER`, `expires_at TIMESTAMPTZ`, `is_active BOOLEAN`
- [ ] T012 [P] Update `apps/backend/src/db/schema/users.ts` — add `plan VARCHAR(20) NOT NULL DEFAULT 'discover' REFERENCES plans(slug)` (FK, not enum)
- [ ] T013 [P] Update `apps/backend/src/db/schema/profiles.ts` — add `monthly_sessions_used INTEGER DEFAULT 0`, `monthly_sessions_reset TIMESTAMPTZ`, `lifter_level VARCHAR(15)`, `legacy_score NUMERIC(5,2)`, `return_rate NUMERIC(5,2)`, `value_created NUMERIC(12,2) DEFAULT 0.00`
- [ ] T014 [P] Update `apps/backend/src/db/schema/career-trajectories.ts` — add `last_refined_at TIMESTAMPTZ` (cooldown anchor) and `selected_path_id UUID FK → trajectory_path_options.id`

### 2b — Migration

- [ ] T015 Write `apps/backend/src/db/migrations/0006_ai_payments_gamification.ts` — applies all 9 new tables (plans, xp_grants, badges, match_scores, pulse_insights, razorpay_orders, subscription_records, trajectory_path_options, promo_codes) + 3 ALTERs (users + profiles + career_trajectories); includes `INSERT INTO plans` seed rows for discover (₹0, limit=1), rise (₹499, limit=5), accelerate (₹999, limit=NULL)
- [ ] T016 Create `apps/backend/src/db/seeds/sprint-6-ai-payments.ts` — dev/staging seed data: 5 users with discover/rise/accelerate plans, pre-seeded XP grants, match scores, one paid Razorpay order, one subscription with `guarantee_start_at` set

### 2c — Constants Files (parallel group)

- [ ] T017 [P] Create `libs/constants/src/badges.ts` — export `BADGE_DEFINITIONS` (display metadata), `BADGE_TRIGGERS` (criteria), `BadgeType` for all 10 Riser badges
- [ ] T018 [P] Update `libs/constants/src/xp-levels.ts` — add `STREAK_MULTIPLIERS` ({ 7: 1.2, 21: 1.5 }), `DAILY_XP_CAP = 5`, `SESSION_COMPLETE_XP = 100`
- [ ] T019 [P] Create `libs/constants/src/plans.ts` — export `PLAN_REFINEMENT_COOLDOWN_DAYS = 7`, `TRAJECTORY_EFFORT_LEVELS`, `PlanSlug` type; **no hardcoded session limits or prices** (those are in the `plans` DB table)
- [ ] T020 [P] Create `libs/constants/src/match-weights.ts` — export `MATCH_SIGNAL_WEIGHTS` (8-signal map: skillMatch=30, experienceRelevance=20, roleProximity=15, industryMatch=10, learningStyle=10, availabilityAlignment=8, engagementLevel=5, trajectorySimilarity=2)
- [ ] T021 [P] Create `libs/constants/src/pulse-types.ts` — export `PULSE_INSIGHT_TYPES` (8 types), `QUIET_HOURS_START = 22`, `QUIET_HOURS_END = 8`, `MAX_DAILY_PUSH = 2`, `MAX_INSIGHTS_PER_REQUEST = 3`

### 2d — Zod Type Files (parallel group)

- [ ] T022 [P] Create `libs/types/src/gamification.ts` — Zod schemas from `contracts/gamification-api.ts` (XpStateResponse, BadgeListResponse, LifterMetricsResponse)
- [ ] T023 [P] Create `libs/types/src/payments.ts` — Zod schemas from `contracts/payments-api.ts` (PlanDefinition, PlansResponse, PromoValidateResponse, CreateOrderRequest with `termsAccepted: boolean` and `promoCode?: string`, CreateOrderResponse with `originalAmountPaise + discountPaise`, CreateSubscriptionRequest, SubscriptionStatusResponse with `guaranteeStartAt + guaranteeExpiresAt`, PlanCheckResponse)
- [ ] T024 [P] Create `libs/types/src/trajectory.ts` — Zod schemas from `contracts/trajectory-api.ts` (TrajectoryPathOption, TrajectoryMilestoneFull, TrajectoryMilestoneGated discriminated union, CareerTrajectoryFull, CareerTrajectoryGated discriminated union, RefinementCooldownStatus, RefineTrajectoryRequest, RefineTrajectoryResponse, TrajectoryResponse)
- [ ] T025 [P] Create `libs/types/src/matching.ts` — Zod schemas from `contracts/matching-api.ts`
- [ ] T026 [P] Create `libs/types/src/pulse.ts` — Zod schemas from `contracts/pulse-api.ts`

### 2e — Apply Migration

- [ ] T027 Apply migration `0006_ai_payments_gamification.ts`; verify all 9 tables exist and `plans` table has 3 rows (discover/rise/accelerate with correct price_inr and session_limit)

**Checkpoint**: Migration applied, constants importable, Zod types pass `tsc --noEmit`, seed data loads without error

---

## Phase 3: User Story 1 — Gamification XP + Badges + Lifter Metrics (Priority: P1) 🎯 MVP

**Goal**: XP grants, level transitions, streak multipliers, badge awards, and Lifter metrics work idempotently.

**Independent Test**: Seed Riser at 490 XP. Fire session_complete event. Verify XP = 590, level = Explorer, `level_up` activity event created, `first_session` badge awarded once. Replay same event → XP still 590 (idempotent).

### Tests for US1 — Write FIRST, Confirm FAILING ⚠️

- [ ] T028 [P] [US1] Write FAILING unit tests for `computeXpWithMultiplier(baseXp, streakDays)` (7-day→1.2x, 21-day→1.5x, <7→1.0x) and `checkDailyCap(userId, date, db)` (5 completions → cap true, 4 → false) in `libs/utils/src/__tests__/xp-engine.test.ts`
- [ ] T029 [P] [US1] Write FAILING unit tests for `checkBadgeEligibility(userId, badgeType, stats)` — all 10 badge types; already awarded → false; threshold not met → false; threshold met → true; in `libs/utils/src/__tests__/badge-engine.test.ts`
- [ ] T030 [P] [US1] Write FAILING unit tests for `computeLifterMetrics(sessions, feedback)` — `lives_impacted` (unique Risers only), `value_created` (sum × 0.85), `return_rate` (Risers with ≥2 sessions / total), `legacy_score` composite formula — in `libs/utils/src/__tests__/lifter-metrics.test.ts`
- [ ] T031 [P] [US1] Write FAILING integration tests for `GET /api/gamification/xp`, `GET /api/gamification/badges`, `GET /api/gamification/lifter-metrics` (403 for wrong user type) in `apps/backend/src/routes/__tests__/gamification.test.ts`

### Implementation for US1

- [ ] T032 [P] [US1] Implement `libs/utils/src/xp-engine.ts` — `computeXpWithMultiplier(baseXp, streakDays): number` (pure) and `checkDailyCap(userId, date, db): Promise<boolean>` (queries xp_grants)
- [ ] T033 [P] [US1] Implement `libs/utils/src/badge-engine.ts` — `checkBadgeEligibility(userId, badgeType, stats): boolean` pure function using `BADGE_TRIGGERS` from constants
- [ ] T034 [P] [US1] Implement `libs/utils/src/lifter-metrics.ts` — `computeLifterMetrics(sessions, feedback): LifterMetrics` pure function using `SESSION_VALUE_INR`
- [ ] T035 [US1] Implement `apps/backend/src/jobs/xp-grant.ts` — BullMQ job; check daily cap; compute multiplier; `INSERT INTO xp_grants ON CONFLICT DO NOTHING`; check level threshold; publish `level_up` to activity_feed; enqueue badge-check job
- [ ] T036 [US1] Implement `apps/backend/src/jobs/badge-check.ts` — BullMQ job; fetch user stats; call `checkBadgeEligibility` for each badge type; `INSERT INTO badges ON CONFLICT DO NOTHING`; write `badge_earned` to activity_feed; idempotency key `user_id:badge_type:trigger_date`
- [ ] T037 [US1] Implement `apps/backend/src/services/xp.service.ts` — `grantXp(userId, actionType, sourceEntityId)` (enqueues xp-grant job), `getCurrentXpState(userId)` (queries xp_grants, returns XpStateResponse)
- [ ] T038 [US1] Implement `apps/backend/src/services/badge.service.ts` — `checkAndAwardBadges(userId)`, `getUserBadges(userId)` querying badges table
- [ ] T039 [US1] Implement `apps/backend/src/services/lifter-metrics.service.ts` — `recomputeLifterMetrics(lifterId)` (queries sessions + feedback, calls `computeLifterMetrics`, updates profiles row, recomputes `lifter_level` from session count thresholds)
- [ ] T040 [US1] Implement `apps/backend/src/routes/gamification.ts` — `GET /api/gamification/xp` (Riser + Dual only), `GET /api/gamification/badges`, `GET /api/gamification/lifter-metrics` (Lifter + Dual only, 403 for Riser-only); rate-limited 100/min; Zod response validation
- [ ] T041 [P] [US1] Implement `apps/frontend/src/components/gamification/XpProgressBar.tsx` — current XP, level name, progress % to next threshold; `accent-cyan` token
- [ ] T042 [P] [US1] Implement `apps/frontend/src/components/gamification/LevelBadge.tsx` — level name chip; `accent-gold` token
- [ ] T043 [US1] Update `apps/frontend/src/components/gamification/BadgeShelf.tsx` — load from `GET /api/gamification/badges`; show loading skeleton; render earned + locked badge placeholders
- [ ] T044 [US1] Update Home page Progress Card in `apps/frontend/src/app/(app)/home/page.tsx` to render `<XpProgressBar>` and `<LevelBadge>` from `GET /api/gamification/xp`

**Checkpoint**: US1 complete — XP idempotent, level-ups fire, badges dedup, Lifter metrics recompute

---

## Phase 4: User Story 2 — Riser Pays for a Session via Razorpay (Priority: P2)

**Goal**: DPDPA consent + optional promo code → server-side order → Razorpay checkout → HMAC webhook → session PENDING.

**Independent Test**: Click "Submit Request". Verify CheckoutForm shows DPDPA checkbox (submit disabled) and promo field. Enter valid promo → discount shown. Check checkbox → submit enabled. Complete test payment → session PENDING, audit log written. Replay webhook → no duplicate session.

### Tests for US2 — Write FIRST, Confirm FAILING ⚠️

- [ ] T045 [P] [US2] Write FAILING integration tests for `POST /api/payments/create-order` — `termsAccepted: false` → 400; valid promo → `discount_paise` written to DB; invalid promo → 422; `terms_accepted = true` stored in `razorpay_orders` — in `apps/backend/src/__tests__/payment-order.test.ts`
- [ ] T046 [P] [US2] Write FAILING integration tests for `POST /api/payments/webhook` — valid HMAC → session PENDING + audit log; invalid HMAC → 400; duplicate webhook → idempotent (no second session row) — in `apps/backend/src/__tests__/payment-webhook.test.ts`
- [ ] T047 [P] [US2] Write FAILING integration test for `GET /api/payments/promo/validate?code=X` — valid code → `{ valid: true, discountPct: 20 }`; expired code → `{ valid: false, message: 'Code expired' }` — in `apps/backend/src/__tests__/promo.test.ts`

### Implementation for US2

- [ ] T048 [US2] Implement `apps/backend/src/middleware/check-plan-quota.ts` — reads `session_limit` from `plans` table via FK (not hardcoded `PLAN_SESSION_LIMITS`); compares against `profiles.monthly_sessions_used`; returns 402 + `upgradeMessage` on excess
- [ ] T049 [US2] Implement `apps/backend/src/services/payment.service.ts`:
  - `validatePromoCode(code)` — checks `promo_codes` (is_active, uses_count < max_uses, expires_at > NOW()); returns discountPct or null
  - `createOrder(req)` — validates `termsAccepted === true` (throws 400 if false); applies promo discount atomically (increments `uses_count`); writes `razorpay_orders` row with `terms_accepted=true`, `promo_code`, `discount_paise`; creates Razorpay order via SDK
  - `handlePaymentWebhook(rawBody, hmacHeader)` — HMAC validation via `crypto.createHmac`; transitions order `created → paid`; creates session PENDING; writes `payment_success`/`payment_failure` audit log
  - `sendReceiptEmail(orderId)` — Postmark HTML receipt; no PII in job payload (orderId only)
- [ ] T050 [US2] Implement payment routes in `apps/backend/src/routes/payments.ts`:
  - `GET /api/payments/promo/validate?code=:code` — returns PromoValidateResponse
  - `POST /api/payments/create-order` — requires `termsAccepted: true`; returns `originalAmountPaise`, `discountPaise`, `amountPaise`
  - `POST /api/payments/webhook` — uses `express.raw({ type: 'application/json' })` (raw body required for HMAC); no auth middleware
  - `GET /api/payments/status?orderId=:id`
  - `GET /api/payments/plan-check` — reads plan + session_limit from `plans` table FK
- [ ] T051 [US2] Implement `apps/frontend/src/components/payments/PromoCodeInput.tsx` — debounced (300ms) `GET /api/payments/promo/validate`; shows "Discount applied: X%" on success or inline error; disabled during form submission
- [ ] T052 [US2] Implement `apps/frontend/src/components/payments/CheckoutForm.tsx` — order summary (original + discounted total), DPDPA Terms & Conditions checkbox (`termsAccepted`), `<PromoCodeInput>`, submit button disabled until `termsAccepted === true`; calls `POST /api/payments/create-order` on submit
- [ ] T053 [US2] Implement `apps/frontend/src/components/payments/RazorpayCheckout.tsx` — lazy-loads Razorpay CDN script; opens checkout with `amountPaise` + `razorpayOrderId`; on success calls `GET /api/payments/status`; on failure shows "Payment failed — try again" with preserved order ID
- [ ] T054 [US2] Update `apps/frontend/src/components/sessions/BookingStep4Confirm.tsx` — render `<CheckoutForm>` then `<RazorpayCheckout>`; replace direct session creation with payment flow
- [ ] T055 [US2] Apply `checkPlanQuota` middleware to `POST /api/sessions` in `apps/backend/src/routes/sessions.ts`

**Checkpoint**: US2 complete — DPDPA consent + promo code → payment → session PENDING, all idempotent

---

## Phase 5: User Story 3 — Subscription Plans & Billing (Priority: P3)

**Goal**: Data-driven plan cards; Razorpay Subscriptions; 7-day guarantee tracking; quota reset; billing history.

**Independent Test**: As Discover Riser, attempt 2nd session → 402 + upgrade prompt. Open PlanUpgradeModal → price from DB, DPDPA checkbox, 7-day guarantee notice, promo field. Complete subscription in test mode. Verify: `users.plan = 'rise'`, `guarantee_start_at` set, `subscription_created` audit log. Cancel → reverts to discover at period end.

### Tests for US3 — Write FIRST, Confirm FAILING ⚠️

- [ ] T056 [P] [US3] Write FAILING integration tests for subscription lifecycle — create → first `subscription.charged` webhook sets `guarantee_start_at`; cancel → `effectiveFrom = current_period_end`; plan reverts to `discover` — in `apps/backend/src/__tests__/subscription.test.ts`
- [ ] T057 [P] [US3] Write FAILING integration test — `GET /api/payments/plans` returns data from DB; changing `price_inr` in `plans` table reflects without code change — in `apps/backend/src/__tests__/plans-table.test.ts`

### Implementation for US3

- [ ] T058 [US3] Implement `apps/backend/src/services/subscription.service.ts`:
  - `createSubscription(userId, plan, termsAccepted, promoCode?)` — validates terms; resolves price from `plans` table (not hardcoded); creates Razorpay subscription; writes `subscription_records` row
  - `handleSubscriptionWebhook(event)` — `subscription.charged` (first): sets `guarantee_start_at = NOW()`, updates `users.plan`; `subscription.cancelled`: schedules downgrade to `discover` at `current_period_end`; `subscription.charged.failed`: sets `past_due`
  - `cancelSubscription(userId)` — sets status=cancelled; returns `effectiveFrom = current_period_end`
  - `resetMonthlyQuota(userId)` — resets `profiles.monthly_sessions_used = 0`, updates `monthly_sessions_reset`
  - `getSubscriptionStatus(userId)` — returns `guaranteeStartAt`, `guaranteeExpiresAt (= +7 days)`, plan data
  - `getBillingHistory(userId)`
- [ ] T059 [US3] Extend `apps/backend/src/routes/payments.ts`:
  - `GET /api/payments/plans` — returns all `is_active` rows from `plans` table (no hardcoded plan data on frontend)
  - `POST /api/payments/subscription/create` — requires `termsAccepted: true`; returns `guaranteeStartAt` (null until first payment)
  - `POST /api/payments/subscription/cancel` — returns `effectiveFrom`
  - `GET /api/payments/subscription` — returns `guaranteeStartAt`, `guaranteeExpiresAt`
  - `GET /api/payments/billing-history`
- [ ] T060 [US3] Implement `apps/backend/src/jobs/monthly-quota-reset.ts` — BullMQ cron job; resets `profiles.monthly_sessions_used = 0` for all users; idempotency key `quota-reset:${year}-${month}`; cron `0 0 1 * *` (1st of month 00:00 IST)
- [ ] T061 [US3] Implement `apps/frontend/src/components/payments/PlanCard.tsx` — data from `GET /api/payments/plans`; shows plan name, price, session limit, features list, "7-day guarantee" badge; "Current Plan" chip for active plan
- [ ] T062 [US3] Implement `apps/frontend/src/components/payments/PlanUpgradeModal.tsx` — shown on quota exceeded (402); displays 3 PlanCards from `GET /api/payments/plans`; includes DPDPA checkbox + promo code via `<CheckoutForm>` in subscription context
- [ ] T063 [US3] Implement `apps/frontend/src/components/payments/BillingHistoryList.tsx` — renders events from `GET /api/payments/billing-history`; date, description, amount, status badge; empty state
- [ ] T064 [US3] Implement `apps/frontend/src/app/(app)/settings/billing/page.tsx` — active plan via `<PlanCard>`, guarantee expiry banner (if `guaranteeExpiresAt` in future), `<BillingHistoryList>`

**Checkpoint**: US3 complete — data-driven plan cards, 7-day guarantee recorded, quota enforced, billing history visible

---

## Phase 6: User Story 4 — Career Trajectory AI (Priority: P4)

**Goal**: Gemini generates 3–4 path options (Screen G); Riser selects one → milestones reveal (Screen G2); server-side plan gating; animated loading screen; 7-day refinement cooldown.

**Independent Test**: Seed Riser (Product Manager → VP Product, fintech). Trigger generation. Verify: 3–4 path option cards each with match %, salary range, ROI, timeline, skill gap count, effort level. Select path 1 → 4–6 milestones within 60s. Discover plan → response body has no `skillGaps`, `yearBySalary`, no milestone `description`/`skillsToDevelop`; `isGated: true` present. Refine immediately → OK (first refinement, no cooldown). Refine again within 7 days → 429 with `retry_after`. Accelerate plan → no cooldown.

### Tests for US4 — Write FIRST, Confirm FAILING ⚠️

- [ ] T065 [P] [US4] Write FAILING unit tests for `buildPathOptionsPrompt(profile)` and `buildMilestonesPrompt(profile, selectedPath)` and `buildLegacyPrompt(lifterProfile)` (output contains required fields; no PII hardcoded) in `libs/utils/src/__tests__/trajectory-prompt.test.ts`
- [ ] T066 [P] [US4] Write FAILING integration test: `discover` plan response from `GET /api/trajectory` must NOT contain `skillGaps`, `yearBySalary`, milestone `description`, milestone `skillsToDevelop`; milestones must have `isGated: true`; `isGated` field must be present on trajectory — in `apps/backend/src/__tests__/trajectory-gating.test.ts`
- [ ] T067 [P] [US4] Write FAILING integration test: first `POST /api/trajectory/refine` → 200; second within 7 days → 429 with `retry_after`; Accelerate plan second refine → 200 — in `apps/backend/src/__tests__/trajectory-refinement.test.ts`
- [ ] T068 [P] [US4] Write FAILING integration tests for `GET /api/trajectory/paths`, `POST /api/trajectory/paths/:id/select`, `GET /api/trajectory/refinement-status`, `GET /api/trajectory/legacy` in `apps/backend/src/routes/__tests__/trajectory.test.ts`

### Implementation for US4

- [ ] T069 [US4] Implement `libs/utils/src/trajectory-prompt.ts` — `buildPathOptionsPrompt(profile)`, `buildMilestonesPrompt(profile, selectedPath)`, `buildLegacyPrompt(lifterProfile)` — all pure functions, no I/O; output schema includes `responseMimeType: 'application/json'` instruction
- [ ] T070 [US4] Implement `apps/backend/src/services/trajectory.service.ts`:
  - `generatePathOptions(userId)` — calls Gemini; validates 3–4 TrajectoryPathOption[] via Zod; stores in `trajectory_path_options`; returns `generationId`
  - `selectPath(userId, pathId)` — sets `is_selected=true`; triggers `generateMilestones()` async; sets `career_trajectories.status = 'generating'`
  - `generateMilestones(userId, pathId)` — calls Gemini; validates TrajectoryMilestone[] Zod; stores in `trajectory_milestones`; sets `career_trajectories.status = 'ready'`
  - `getTrajectory(userId)` — applies server-side gating: if `user.plan === 'discover'` returns `CareerTrajectoryGated` (omits `skillGaps`, `yearBySalary`; milestones get `isGated: true`, no `description`/`skillsToDevelop`); otherwise `CareerTrajectoryFull`
  - `refineTrajectory(userId, req)` — checks `isFirstRefinement` flag; if not first, enforces `PLAN_REFINEMENT_COOLDOWN_DAYS` cooldown (skip if Accelerate plan); archives current; triggers `generatePathOptions()`; updates `last_refined_at`
  - `getRefinementStatus(userId)` — returns `RefinementCooldownStatus` (canRefine, cooldownDays, nextRefineAt, isFirstRefinement)
  - `getLegacyTrajectory(lifterId)` — returns legacy trajectory; placeholder if zero sessions
- [ ] T071 [US4] Implement `apps/backend/src/routes/trajectory.ts`:
  - `GET /api/trajectory` — returns TrajectoryResponse (trajectory|null, pathOptions, refinementStatus, userPlan)
  - `GET /api/trajectory/paths` — current generation's path options
  - `POST /api/trajectory/paths/:pathId/select` — returns `{ selectedPathId, trajectoryStatus }`
  - `POST /api/trajectory/refine` — validates cooldown; 429 + `retry_after` header if blocked; returns RefineTrajectoryResponse with new `generationId`
  - `GET /api/trajectory/refinement-status`
  - `GET /api/trajectory/legacy`
- [ ] T072 [US4] Implement `apps/frontend/src/components/trajectory/TrajectoryGenerating.tsx` — animated loading screen with 4 cycling messages; retry button on failed state; renders within 500ms of trigger
- [ ] T073 [P] [US4] Implement `apps/frontend/src/components/trajectory/TrajectoryPathCard.tsx` — one Screen G card: path name, match % badge (`accent-cyan`), salary range INR, ROI indicator, timeline, skill gap count, effort level pill; selectable on click
- [ ] T074 [US4] Implement `apps/frontend/src/components/trajectory/TrajectoryPathGrid.tsx` — Screen G: renders 3–4 `<TrajectoryPathCard>`; handles selection state; calls `POST /api/trajectory/paths/:id/select` on selection
- [ ] T075 [US4] Implement `apps/frontend/src/components/trajectory/TrajectoryGatedOverlay.tsx` — overlay with `upgradeCtaText` and upgrade button linking to `/settings/billing`; rendered over gated content when `isGated === true`
- [ ] T076 [US4] Update `apps/frontend/src/components/trajectory/TrajectoryMilestoneCard.tsx` — renders `TrajectoryMilestoneFull` (all fields) or `TrajectoryMilestoneGated` (name + timeline visible; description/skills replaced by `<TrajectoryGatedOverlay>`)
- [ ] T077 [US4] Implement `apps/frontend/src/hooks/useTrajectoryPolling.ts` — polls `GET /api/trajectory` every 5s while `status === 'generating'`; stops on `'ready'` or `'failed'`; exposes `{ pathOptions, trajectory, refinementStatus, isGenerating, error }`
- [ ] T078 [US4] Update `apps/frontend/src/app/(app)/rise/page.tsx` — Screen G (TrajectoryPathGrid) when `pathOptions.length > 0 && !trajectory`; `<TrajectoryGenerating>` when generating; Screen G2 (milestone cards) when trajectory ready; refinement button shows cooldown message or active based on `refinementStatus`

**Checkpoint**: US4 complete — multi-path Screen G, gating verified by field absence, 7-day cooldown enforced, Accelerate exempt

---

## Phase 7: User Story 5 — Real 8-Signal Matching Algorithm (Priority: P5)

**Goal**: Match scores use real 8-signal formula; Redis-cached (TTL 25h); nightly batch; Connect page <200ms.

**Independent Test**: Seed Riser (goal=Engineering Manager, skills=leadership+system design) + matched Lifter. Verify score ≥ 80. Non-matching Lifter → score ≤ 20. Second request served from Redis in <200ms. Update profile → recompute within 5min.

### Tests for US5 — Write FIRST, Confirm FAILING ⚠️

- [ ] T079 [P] [US5] Write FAILING unit tests for `computeMatchScore()` — all 8 signals, weight sum = 100, `jaccardSimilarity()` returns 0 for disjoint/1 for identical, incomplete profile → 50 — in `libs/utils/src/__tests__/match-score.test.ts`
- [ ] T080 [P] [US5] Write FAILING integration tests — Redis cache hit <200ms; nightly batch idempotency (re-run produces no duplicate entries) — in `apps/backend/src/__tests__/matching.test.ts`

### Implementation for US5

- [ ] T081 [US5] Update `libs/utils/src/match-score.ts` — extend 5 → 8 signals using `MATCH_SIGNAL_WEIGHTS`; add `jaccardSimilarity(setA, setB)` for trajectory signal; return `breakdown` object; incomplete profile guard → `{ score: 50, profileIncomplete: true }`
- [ ] T082 [US5] Implement `apps/backend/src/services/matching.service.ts` — `computeAndCacheScore(riserId, lifterId)` (writes DB + Redis; key `match:${riserId}:${lifterId}`; TTL 25h); `getCachedScore(riserId, lifterId)` (Redis-first, DB fallback, synchronous compute on miss); `triggerRecompute(riserId, triggeredBy)` (enqueues pair jobs)
- [ ] T083 [P] [US5] Implement `apps/backend/src/jobs/match-score-nightly.ts` — BullMQ cron; fans out `match-score-pair` jobs for all Riser-Lifter combos; idempotency key `nightly:${date}`; cron `30 20 * * *` (2AM IST)
- [ ] T084 [P] [US5] Implement `apps/backend/src/jobs/match-score-pair.ts` — one pair; writes DB + Redis; idempotency key `pair:${riserId}:${lifterId}:${date}`
- [ ] T085 [US5] Implement `apps/backend/src/routes/matching.ts` — `POST /api/matching/recompute`; rate-limited 5/min; returns `{ jobsEnqueued }`
- [ ] T086 [US5] Update `GET /api/connect/experts` in `apps/backend/src/routes/connect.ts` — include `matchScore` + `matchBreakdown` from `matching.service.getCachedScore()`; synchronous fallback on cache miss; sort by score when `?sort=best_match`
- [ ] T087 [US5] Update `apps/frontend/src/app/(app)/connect/page.tsx` — render real `matchScore` + signal breakdown from API (remove Sprint 4 placeholder)

**Checkpoint**: US5 complete — real scores on Connect page, Redis cache hit <200ms, nightly batch idempotent

---

## Phase 8: User Story 6 — Pulse AI Insights (Priority: P6)

**Goal**: Home page "Pulse Insights" (replaces Priority Actions) with ≤3 Gemini-generated insight cards; Pub/Sub delivery; quiet hours; daily push cap.

**Independent Test**: Seed Riser with session tomorrow + 7-day streak. Load Home page. Verify: ≤3 cards; `session_prep` and `streak_celebration` present; each has rationale. Dismiss → card removed. Time = 22:01 IST → push held; in-page insights still shown.

### Tests for US6 — Write FIRST, Confirm FAILING ⚠️

- [ ] T088 [P] [US6] Write FAILING unit tests for quiet hours enforcement and `MAX_DAILY_PUSH` cap; insight idempotency (same triggering_event_id not re-inserted) — in `apps/backend/src/__tests__/pulse.test.ts`
- [ ] T089 [P] [US6] Write FAILING integration tests — `GET /api/pulse/insights` ≤3 cards, 10/min limit; `POST /api/pulse/insights/:id/dismiss` sets `dismissed_at`; `POST /api/pulse/events` valid OIDC → 200, missing → 401, enqueues job — in `apps/backend/src/__tests__/pulse-integration.test.ts`

### Implementation for US6

- [ ] T090 [US6] Implement `apps/backend/src/services/pulse.service.ts`:
  - `generateInsights(userId, triggerEvent)` — calls Gemini; validates via Zod; `INSERT INTO pulse_insights ON CONFLICT DO NOTHING`; enforces 3-card cap; respects quiet hours for push; no PII in generation input
  - `getActiveInsights(userId)` — returns ≤3 undismissed insights ordered by delivered_at DESC; fresh per request
  - `dismissInsight(userId, insightId)` — sets `dismissed_at = NOW()`
- [ ] T091 [US6] Implement `apps/backend/src/jobs/pulse-deliver.ts` — BullMQ job; idempotency key `${userId}:${insightType}:${triggeringEventId}`; calls `pulse.service.generateInsights()`; sends push via `in_app_notifications` respecting daily cap; no PII in payload
- [ ] T092 [US6] Implement `apps/backend/src/routes/pulse.ts` — `GET /api/pulse/insights` (rate-limited 10/min), `POST /api/pulse/insights/:id/dismiss`, `POST /api/pulse/events` (OIDC-validated Pub/Sub push webhook; enqueues pulse-deliver job)
- [ ] T093 [US6] Add Pub/Sub publish to `apps/backend/src/services/session.service.ts` — on session COMPLETED: publish `{ userId, eventType: 'session_complete', sessionId }` to `PUBSUB_TOPIC_PULSE`
- [ ] T094 [P] [US6] Add Pub/Sub publish to `apps/backend/src/services/xp.service.ts` — on streak 7/21-day: publish `{ userId, eventType: 'streak_milestone', streakDays }`
- [ ] T095 [P] [US6] Add Pub/Sub publish to `apps/backend/src/services/profile.service.ts` — on profile save: publish `{ userId, eventType: 'profile_updated' }`
- [ ] T096 [P] [US6] Implement `apps/frontend/src/hooks/usePulseInsights.ts` — React Query fetch of `GET /api/pulse/insights`; calls dismiss endpoint; returns `{ insights, isLoading, dismiss }`
- [ ] T097 [US6] Implement `apps/frontend/src/components/pulse/PulseInsightsPanel.tsx` — ≤3 insight cards (icon, title, description, rationale in italic, CTA link, dismiss ×); empty state; uses `bg-card` + `accent-cyan` tokens
- [ ] T098 [US6] Update `apps/frontend/src/app/(app)/home/page.tsx` — replace static "Priority Actions" section with `<PulseInsightsPanel>` using `usePulseInsights`; rename heading to "Pulse Insights"; skeleton while loading; Gemini failures → empty panel (no error shown)

**Checkpoint**: US6 complete — Pulse Insights live on Home page, Pub/Sub delivery, quiet hours enforced, Gemini failures silent

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: Rate limits, PII audit, bundle verification, Lighthouse, coverage gates, smoke tests.

- [ ] T099 [P] Run `@next/bundle-analyzer` on `apps/frontend` — verify `razorpay`, `@google-cloud/vertexai`, `@google-cloud/pubsub` do NOT appear in frontend bundle (Constitution IV)
- [ ] T100 Verify all 5 new route groups return 429 + `Retry-After` header at their defined rate limits (Pulse 10/min, matching 5/min, payments 10/min, trajectory 10/min, gamification 100/min)
- [ ] T101 [P] PII audit — grep all 6 BullMQ job files and service log statements for user name/email/phone strings; verify only entity IDs in job payloads; document result
- [ ] T102 [P] Run Lighthouse audit on `/settings/billing` — verify ≥95 Performance, Accessibility, Best Practices
- [ ] T103 [P] Run Lighthouse audit on updated `/home` (PulseInsightsPanel + XP bar) — verify ≥95
- [ ] T104 [P] Run Lighthouse audit on updated `/rise` (multi-path trajectory) — verify ≥95
- [ ] T105 [P] Run Lighthouse audit on updated `/connect` (real match scores) — verify ≥95
- [ ] T106 Run Vitest coverage — verify ≥80% on xp-engine, badge-engine, lifter-metrics, match-score, payment.service webhook handler, pulse.service; ≥70% on useTrajectoryPolling, usePulseInsights; fix gaps until thresholds met
- [ ] T107 Run all 6 smoke test scenarios from `quickstart.md` against fresh seeded environment (US1–US6 including idempotency re-runs and Gemini failure fallback); assert checkout opens < 3s (SC-002)
- [ ] T108 Verify plans table contract (SC-011): change `price_inr` for `rise` plan directly in DB; confirm `GET /api/payments/plans` reflects change without code redeploy
- [ ] T109 Verify Discover-plan API integration test (SC-004a): assert `GET /api/trajectory` response body does NOT contain `skillGaps`, `yearBySalary`, milestone `description`, milestone `skillsToDevelop` for Discover user
- [ ] T110 Verify refinement cooldown integration test (SC-004b): `POST /api/trajectory/refine` returns 429 within 7 days for Rise plan; Accelerate plan returns 200
- [ ] T111 Wire XP grant triggers into existing Sprint 5 services: call `xp.service.grantXp('session_complete', sessionId)` in `apps/backend/src/services/session.service.ts` on COMPLETED; `grantXp('feedback_received', feedbackId)` in feedback handler; `grantXp('profile_update', date)` in `apps/backend/src/services/profile.service.ts`
- [ ] T112 Wire automatic match recompute: call `matching.service.triggerRecompute({ triggeredBy: 'profile_update', riserId })` in profile.service on save; `triggeredBy: 'session_complete'` in session.service on COMPLETED

**Checkpoint**: All Definition of Done items verified ✅

---

## Phase 10: User Story 7 — Trajectory Update Notifications & "What Changed" Summary (Priority: P4)

**Story goal**: When a trajectory undergoes a significant change, `trajectory_updated` is flagged, an in-app notification is created, and the Rise page shows a dismissible "What Changed" badge. Minor changes are applied silently. (v2 row 27, FR-046–FR-050)

**Independent test**: Simulate a significant trajectory change (add new skill gap). Assert `career_trajectories.trajectory_updated = true` and an `in_app_notifications` record created. Visit Rise page → badge visible. Open "What Changed" panel → change listed in plain language. Dismiss → `trajectory_updated = false`. Simulate minor change (2-week timeline shift) → no flag set.

- [ ] T113 [US7] Write failing integration test in `apps/backend/src/__tests__/trajectory/trajectory-change.test.ts`: (a) significant change applied → `trajectory_updated = true`, `previous_snapshot` stored, `in_app_notifications` row created; (b) minor change applied → `trajectory_updated` unchanged, no notification; (c) dismiss endpoint called → `trajectory_updated = false` — MUST FAIL before implementation
- [ ] T114 [US7] Add `trajectory_updated BOOLEAN NOT NULL DEFAULT false`, `previous_snapshot JSONB NULL`, `sessions_count INTEGER NOT NULL DEFAULT 0` columns to `career_trajectories` in `apps/backend/src/db/schema/trajectory.ts`; run `npx drizzle-kit generate` to produce migration `0007_trajectory_notifications.sql`
- [ ] T115 [US7] Implement `classifyTrajectoryChange(oldSnapshot, newSnapshot, config)` in `apps/backend/src/services/trajectory-change.service.ts` — loads thresholds from `apps/backend/src/config/trajectory-change-config.ts`; returns `{ classification: 'significant' | 'minor', changes: string[] }`; `changes` is the human-readable diff list — T113 must now pass (partial)
- [ ] T116 [US7] Implement `applyTrajectoryChange(db, trajectoryId, newData)` in `apps/backend/src/services/trajectory.service.ts` — calls `classifyTrajectoryChange`; if significant: stores `previous_snapshot`, sets `trajectory_updated = true`, inserts `in_app_notifications` row (`{ user_id, type: 'trajectory_updated', payload: { changes } }`); if minor: applies silently; T113 must now fully pass
- [ ] T117 [P] [US7] Implement `PATCH /api/trajectory/:id/dismiss-update` in `apps/backend/src/routes/trajectory.ts` — sets `trajectory_updated = false`; returns 204; requires auth
- [ ] T118 [P] [US7] Implement `apps/backend/src/config/trajectory-change-config.ts` — exports `TRAJECTORY_CHANGE_CONFIG` object with thresholds: `{ newSkillGap: true, salaryChangePct: 10, timelineShiftWeeks: 4, stageReorder: true }`; loaded at startup; config-driven not hardcoded (FR-049)
- [ ] T119 [P] [US7] Write component test for `TrajectoryUpdatedBadge` in `apps/frontend/src/components/rise/__tests__/TrajectoryUpdatedBadge.test.tsx` — renders when `trajectoryUpdated=true`; hidden when `false`; clicking opens `WhatChangedPanel`; dismiss button calls PATCH endpoint — MUST FAIL before T120
- [ ] T120 [US7] Implement `apps/frontend/src/components/rise/TrajectoryUpdatedBadge.tsx` + `WhatChangedPanel.tsx` — badge shows on Rise page when `trajectory_updated=true`; panel lists `changes` strings from notification payload; dismiss calls `PATCH /api/trajectory/:id/dismiss-update` and hides badge; uses design tokens only — T119 must now pass
- [ ] T121 [US7] Update `apps/frontend/src/app/(app)/rise/page.tsx` — include `<TrajectoryUpdatedBadge>` conditional render; fetch `trajectory_updated` status from `GET /api/rise` response

**Checkpoint**: Trajectory change notification E2E verified (significant change → badge visible → dismiss → cleared) ✅

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — start immediately
- **Phase 2 (Foundation)**: Depends on Phase 1 — **BLOCKS all user story phases** (T027 gate)
- **Phase 3 (US1)**: Depends on Phase 2 (T027) — independent of other stories
- **Phase 4 (US2)**: Depends on Phase 2 — independent of US1
- **Phase 5 (US3)**: Depends on Phase 2 + Phase 4 (`payment.service` reused by subscription flow)
- **Phase 6 (US4)**: Depends on Phase 2 — independent of US1–US3
- **Phase 7 (US5)**: Depends on Phase 2 — independent of US1–US4
- **Phase 8 (US6)**: Depends on Phase 2 + Phase 3 (XP service Pub/Sub publish hooks)
- **Phase 9 (Polish)**: Depends on all user story phases complete

### User Story Dependencies

- **US1 (P1)**: Foundation only — no other story deps
- **US2 (P2)**: Foundation only — independent
- **US3 (P3)**: Foundation + US2 (payment.service reused in subscription flow)
- **US4 (P4)**: Foundation only — independent
- **US5 (P5)**: Foundation only — independent
- **US6 (P6)**: Foundation + US1 (XP service Pub/Sub publish call in T094)

### TDD Order Within Each Story

1. Write test tasks (marked ⚠️) → verify RED
2. Pure functions (libs/utils) before services
3. Services before routes
4. Backend routes before frontend components
5. Core implementation before integration hooks (Pub/Sub, XP triggers)

---

## Parallel Execution Examples

### Phase 2 — Maximum Parallelism

```bash
# All schema files in parallel (T003–T014):
Task: "Create plans.ts Drizzle schema"
Task: "Create xp-grants.ts Drizzle schema"
Task: "Create badges.ts Drizzle schema"
...
# Then T015 (migration) after all schema files complete

# All constants + Zod types in parallel (T017–T026):
Task: "Create badges.ts constants"
Task: "Update xp-levels.ts"
Task: "Create plans.ts constants"
...
```

### Phase 6 (US4) — TDD Parallel

```bash
# All US4 tests in parallel (must FAIL first):
Task: "Write FAILING unit tests for trajectory-prompt.ts"
Task: "Write FAILING integration test for server-side gating"
Task: "Write FAILING integration test for 7-day cooldown"
Task: "Write FAILING integration tests for trajectory routes"

# Then pure function + service + routes sequentially
```

---

## Implementation Strategy

### MVP First (US1 + US2 Only)

1. Phase 1: Setup
2. Phase 2: Foundation (T027 gate — CRITICAL)
3. Phase 3: US1 Gamification
4. Phase 4: US2 Session Payments
5. **STOP and VALIDATE**: XP idempotency, badges, payment end-to-end

### Full Sprint 6 Delivery

1. Setup → Foundation → US1 → US2 (MVP, sequential)
2. US3 (depends on US2)
3. US4, US5, US6 in parallel (all independent of each other after Foundation)
4. Phase 9 Polish

### Parallel Team Strategy (4 developers)

After Foundation (T027) completes:
- **Dev A**: US1 Gamification (Phase 3)
- **Dev B**: US2 Session Payments (Phase 4) → US3 Subscriptions (Phase 5)
- **Dev C**: US4 Trajectory AI (Phase 6) — largest phase
- **Dev D**: US5 Matching (Phase 7) → US6 Pulse AI (Phase 8)

All converge on Phase 9 Polish.

---

## Notes

- `[P]` tasks operate on different files — no write conflicts
- TDD: test task IDs are strictly lower than implementation counterparts within each phase
- `POST /api/payments/webhook` MUST use `express.raw({ type: 'application/json' })` — NOT `express.json()`; raw body required for HMAC validation
- `plans` table is the **only** source of session limits and prices; `PLAN_SESSION_LIMITS` constant removed — reads are always via FK join to `plans` table
- `terms_accepted: true` in `razorpay_orders` is a server-side gate — the API must reject orders without prior consent (SC-012)
- Server-side trajectory gating is verified by field-absence integration test (SC-004a), NOT by UI blur check
- Trajectory refinement cooldown is `PLAN_REFINEMENT_COOLDOWN_DAYS = 7` days; `isFirstRefinement = true` → no cooldown on first use; Accelerate plan always exempt
- `INSERT ON CONFLICT DO NOTHING` is the idempotency mechanism for `xp_grants`, `badges`, `pulse_insights` — race-condition safe at DB level
- Gemini failures in trajectory (T070) and pulse (T090) MUST be silent to users per Constitution VIII
- Match score Redis key TTL is 25 hours (not 24) to survive nightly batch timing drift
- All BullMQ job payloads MUST contain only entity IDs — no PII; insight/notification text rendered at delivery time
