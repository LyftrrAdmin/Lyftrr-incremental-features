# Implementation Plan: Pulse AI Engine, Matching Algorithm, Career Trajectory AI, Gamification, and Razorpay Payments

**Branch**: `spec-kit/v2` | **Date**: 2026-04-17 | **Updated**: 2026-04-20 | **Spec**: [spec.md](./spec.md)  
**Input**: `specs/006-ai-payments-gamification/spec.md` (53 FRs, 6 user stories, 13 SCs)

---

## Summary

Sprint 6 activates the intelligence and monetisation layers of LYFTRR. The XP/badge gamification engine (idempotent via DB UNIQUE constraints) drives engagement. Razorpay handles session payments (server-side order → DPDPA consent + optional promo code → client checkout → HMAC webhook → session PENDING) and subscription plan enforcement. Plans are data-driven via a `plans` DB table (discover/rise/accelerate — not hardcoded enums). Gemini 2.5 Pro (Vertex AI) generates **3–4 trajectory path options** for comparison (Screen G); the Riser selects one path which triggers the detailed trajectory reveal (Screen G2) with server-side plan gating; refinement has a 7-day cooldown. Pulse AI insights replace Priority Actions. The 8-signal match scoring algorithm replaces the Sprint 4 stub (Redis-cached, BullMQ nightly batch). Three new npm packages added to backend: `razorpay`, `@google-cloud/vertexai`, `@google-cloud/pubsub`.

---

## Technical Context

**Language/Version**: TypeScript 5.x (frontend + backend + libs)
**Primary Dependencies**: Express (backend), Next.js 16 App Router (frontend), Drizzle ORM, BullMQ (Redis), `razorpay`, `@google-cloud/vertexai`, `@google-cloud/pubsub` (all backend-only new packages)
**Storage**: PostgreSQL (primary state) — 9 new tables (+ 2 ALTERs on existing); Redis (match score cache + BullMQ queues)
**Testing**: Vitest (unit + integration), Playwright (E2E)
**Target Platform**: GCP Cloud Run (backend), Vercel/Cloud Run (frontend)
**Performance Goals**: Match score <200ms (cache hit), Trajectory <60s (Gemini), Pulse insights <2s (Home page), Razorpay checkout <3s
**Constraints**: No PII in job payloads/logs; Razorpay HMAC validation required; XP idempotency enforced at DB level; no per-Lifter pricing in Sprint 6
**Scale/Scope**: ~100 seed users; nightly match batch ~10,000 pairs (100 Risers × 100 Lifters initially)

---

## Constitution Check

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Impact Over Revenue | ✅ | "session value" not "price"; "lives impacted" not "revenue"; all payment copy uses approved terminology |
| II. AI Enhances, Never Replaces | ✅ | Every Pulse insight + trajectory milestone includes a `rationale` sentence; AI failures are silent; no AI chatbot |
| III. Three User Types | ✅ | XP for Risers; Lifter metrics for Lifters; Dual users inherit both; all endpoints handle all three types |
| IV. Mobile-First, India-Optimised | ✅ | Razorpay CDN checkout (UPI support); 100ms video already in place; bundle audit in Polish phase |
| V. Config-Driven Navigation | ✅ | No new nav items in Sprint 6 (Pulse is on Home page, not a new nav destination) |
| VI. Design Tokens | ✅ | XP bar, level badges, match score badges use existing `accent-cyan`, `accent-gold` tokens |
| VII. Data Integrity (PostgreSQL + ORM) | ✅ | 6 new tables via Drizzle schema files; migration file `0006_ai_payments_gamification.ts`; no raw SQL |
| VIII. Compliance-First | ✅ | DPDPA consent checkbox on checkout recorded server-side before order creation; no PII in Razorpay order payloads or BullMQ job data; payment audit logs written for all events; HMAC webhook validation; 7-day guarantee_start_at recorded |
| IX. Graceful Degradation | ✅ | Gemini failure → cached/skeleton trajectory; Razorpay outage → retry CTA + order ID preserved; Redis miss → synchronous fallback score |
| X. Shared Type Contracts | ✅ | 5 new contract files in `contracts/`; Zod schemas derived for all; frontend/backend share from `libs/types` |
| XI. Background Job Design | ✅ | 6 new job types; all idempotent; max 3 retries, exponential backoff; dead-letter queue; no PII in logs; versioned payloads |
| XII. Rate Limiting | ✅ | Pulse insights: 10/min; matching recompute: 5/min; payments: 10/min; all return 429 + Retry-After |
| XIII. Clean Code | ✅ | XP engine, badge engine, match scorer all extracted as pure functions in `libs/utils`; max 30-line functions |
| XIV. TDD | ✅ | All test tasks precede implementation tasks in tasks.md; RED before GREEN enforced |

---

## Project Structure

```text
specs/006-ai-payments-gamification/
├── plan.md               # This file
├── research.md           # 6 decisions
├── data-model.md         # 9 new tables + 2 existing table ALTERs
├── contracts/
│   ├── gamification-api.ts
│   ├── payments-api.ts
│   ├── matching-api.ts
│   ├── pulse-api.ts
│   └── trajectory-api.ts
├── quickstart.md         # 6 smoke test scenarios
└── tasks.md              # /speckit-tasks output (not yet generated)

apps/backend/src/
├── db/
│   ├── schema/
│   │   ├── xp-grants.ts             (NEW)
│   │   ├── badges.ts                (NEW)
│   │   ├── match-scores.ts          (NEW)
│   │   ├── pulse-insights.ts        (NEW)
│   │   ├── razorpay-orders.ts           (NEW — + terms_accepted, promo_code, discount_paise)
│   │   ├── subscription-records.ts      (NEW — + guarantee_start_at)
│   │   ├── plans.ts                     (NEW — data-driven plan definitions + seed)
│   │   ├── trajectory-path-options.ts   (NEW — multi-path comparison)
│   │   └── promo-codes.ts               (NEW)
│   ├── migrations/
│   │   └── 0006_ai_payments_gamification.ts  (NEW)
│   └── seeds/
│       └── sprint-6-ai-payments.ts  (NEW)
├── services/
│   ├── xp.service.ts                (NEW)
│   ├── badge.service.ts             (NEW)
│   ├── lifter-metrics.service.ts    (NEW)
│   ├── payment.service.ts           (NEW)
│   ├── subscription.service.ts      (NEW)
│   ├── trajectory.service.ts        (NEW)
│   ├── matching.service.ts          (NEW — upgrades Sprint 4 match-score util)
│   └── pulse.service.ts             (NEW)
├── routes/
│   ├── gamification.ts              (NEW — GET /api/gamification/xp, /badges, /lifter-metrics)
│   ├── payments.ts                  (NEW — /api/payments/*)
│   ├── trajectory.ts                (NEW — /api/trajectory/*)
│   ├── matching.ts                  (NEW — /api/matching/recompute)
│   └── pulse.ts                     (NEW — /api/pulse/insights, /events)
├── jobs/
│   ├── xp-grant.ts                  (NEW)
│   ├── badge-check.ts               (NEW)
│   ├── match-score-nightly.ts       (NEW)
│   ├── match-score-pair.ts          (NEW)
│   ├── pulse-deliver.ts             (NEW)
│   └── monthly-quota-reset.ts       (NEW)
└── middleware/
    └── check-plan-quota.ts          (NEW)

libs/
├── constants/src/
│   ├── badges.ts                    (NEW)
│   ├── plans.ts                     (NEW)
│   ├── match-weights.ts             (NEW)
│   ├── pulse-types.ts               (NEW)
│   └── xp-levels.ts                 (UPDATE — add STREAK_MULTIPLIERS, DAILY_XP_CAP)
├── utils/src/
│   ├── xp-engine.ts                 (NEW — computeXpWithMultiplier, checkDailyCap)
│   ├── badge-engine.ts              (NEW — checkBadgeEligibility)
│   ├── lifter-metrics.ts            (NEW — computeLifterMetrics)
│   ├── match-score.ts               (UPDATE — 5 signals → 8 signals)
│   └── trajectory-prompt.ts         (NEW — buildTrajectoryPrompt, buildLegacyPrompt)
└── types/src/
    ├── gamification.ts              (NEW — Zod schemas from gamification-api.ts)
    ├── payments.ts                  (NEW — Zod schemas from payments-api.ts)
    ├── matching.ts                  (NEW — Zod schemas from matching-api.ts)
    ├── pulse.ts                     (NEW — Zod schemas from pulse-api.ts)
    └── trajectory.ts                (NEW — Zod schemas from trajectory-api.ts)

apps/frontend/src/
├── app/(app)/
│   ├── home/page.tsx                (UPDATE — replace Priority Actions stub with PulseInsightsPanel)
│   ├── rise/page.tsx                (UPDATE — replace static stubs with AI trajectory data)
│   ├── connect/page.tsx             (UPDATE — use real match scores from API)
│   └── settings/billing/page.tsx   (NEW — Plan & Billing page)
├── components/
│   ├── gamification/
│   │   ├── XpProgressBar.tsx        (NEW)
│   │   ├── LevelBadge.tsx           (NEW)
│   │   └── BadgeShelf.tsx           (UPDATE — load from /api/gamification/badges)
│   ├── payments/
│   │   ├── RazorpayCheckout.tsx     (NEW — opens Razorpay modal, CDN script)
│   │   ├── CheckoutForm.tsx         (NEW — DPDPA checkbox + promo code + order summary)
│   │   ├── PromoCodeInput.tsx       (NEW — real-time validation input)
│   │   ├── PlanCard.tsx             (NEW — pricing screen plan card, data from plans table)
│   │   ├── PlanUpgradeModal.tsx     (NEW — shown when quota exceeded)
│   │   └── BillingHistoryList.tsx   (NEW)
│   ├── pulse/
│   │   └── PulseInsightsPanel.tsx   (NEW — replaces Priority Actions section)
│   └── trajectory/
│       ├── TrajectoryPathCard.tsx      (NEW — one card in Screen G multi-path comparison)
│       ├── TrajectoryPathGrid.tsx      (NEW — Screen G: 3-4 path cards side by side)
│       ├── TrajectoryMilestoneCard.tsx (UPDATE — plan-gated rendering)
│       ├── TrajectoryGatedOverlay.tsx  (NEW — upgrade CTA overlay for gated content)
│       └── TrajectoryGenerating.tsx    (NEW — animated loading screen with cycling messages)
└── hooks/
    ├── useTrajectoryPolling.ts      (NEW — polls /api/trajectory until status="ready")
    └── usePulseInsights.ts          (NEW — fetches /api/pulse/insights on Home page load)
```

---

## Implementation Phases

### Phase A: Foundation (DB + Constants + Types)

**Goal**: Migration applied, constants updated, Zod types available. All subsequent phases depend on this.

Deliverables:
- Drizzle schema files for 9 new tables: `plans`, `xp_grants`, `badges`, `match_scores`, `pulse_insights`, `razorpay_orders`, `subscription_records`, `trajectory_path_options`, `promo_codes`
- Drizzle ALTER files for 2 existing tables: `career_trajectories` (+ `last_refined_at`, `selected_path_id`), `users` (+ `plan` FK)
- Migration `0006_ai_payments_gamification.ts` — includes `plans` table seed data (discover/rise/accelerate rows)
- `libs/constants/src/badges.ts`, `match-weights.ts`, `pulse-types.ts`
- Update `libs/constants/src/plans.ts` — add `PLAN_REFINEMENT_COOLDOWN_DAYS = 7`, `PlanSlug` type; remove hardcoded session limits (now in DB)
- Update `libs/constants/src/xp-levels.ts` (add `STREAK_MULTIPLIERS`, `DAILY_XP_CAP = 5`, `SESSION_COMPLETE_XP = 100`)
- Zod schema files in `libs/types/src/` for all 5 new contract domains (updated contracts)
- Sprint 6 seed file

---

### Phase B: Gamification XP Engine (US1-a)

**Goal**: XP grants, level transitions, and streak multipliers work correctly and idempotently.

Deliverables:
- `libs/utils/src/xp-engine.ts` — `computeXpWithMultiplier(baseXp, streakDays)`, `checkDailyCap(userId, date, db)`
- `apps/backend/src/jobs/xp-grant.ts` — BullMQ job handler; `INSERT ON CONFLICT DO NOTHING`; level threshold check; publishes `level_up` activity event
- `apps/backend/src/services/xp.service.ts` — `grantXp()`, `getCurrentXpState()`
- `apps/backend/src/routes/gamification.ts` — `GET /api/gamification/xp`

---

### Phase C: Badges + Lifter Metrics (US1-b)

**Goal**: All 10 badges awarded idempotently; Lifter metrics recomputed on each session completion.

Deliverables:
- `libs/utils/src/badge-engine.ts` — `checkBadgeEligibility(userId, badgeType, stats)` pure function
- `libs/utils/src/lifter-metrics.ts` — `computeLifterMetrics(sessions, feedback)` pure function
- `apps/backend/src/jobs/badge-check.ts` — runs after each XP grant; checks all badge eligibility
- `apps/backend/src/services/badge.service.ts` — `checkAndAwardBadges(userId)`
- `apps/backend/src/services/lifter-metrics.service.ts` — `recomputeLifterMetrics(lifterId)`
- `GET /api/gamification/badges`, `GET /api/gamification/lifter-metrics` endpoints

---

### Phase D: Razorpay Session Payments (US2)

**Goal**: Full payment flow: DPDPA consent + optional promo code → server-side order → Razorpay checkout → HMAC webhook → session PENDING → audit log.

Deliverables:
- `apps/backend/src/middleware/check-plan-quota.ts` — `checkPlanQuota(userId)` middleware; reads session limit from `plans` table (not hardcoded)
- `apps/backend/src/services/payment.service.ts`:
  - `validatePromoCode(code)` — checks `promo_codes` table (`is_active`, `uses_count < max_uses`, `expires_at > NOW()`); returns `discountPct`
  - `createOrder(req)` — validates `termsAccepted === true` (400 if false); applies promo discount atomically; writes `razorpay_orders` row with `terms_accepted=true`, `promo_code`, `discount_paise`; creates Razorpay order
  - `handlePaymentWebhook(rawBody, hmacHeader)` — validates HMAC; transitions order `created → paid`; triggers session PENDING creation; writes audit log
  - `sendReceiptEmail(orderId)` — post-webhook receipt email (no PII in job payload)
- `apps/backend/src/routes/payments.ts`:
  - `GET /api/payments/promo/validate?code=:code` — returns `PromoValidateResponse`
  - `POST /api/payments/create-order` — requires `termsAccepted: true`; returns `originalAmountPaise`, `discountPaise`, `amountPaise`
  - `POST /api/payments/webhook` — raw body; HMAC validated
  - `GET /api/payments/status?orderId=:id`
  - `GET /api/payments/plan-check` — reads plan + session limit from `plans` table
- `apps/frontend/src/components/payments/CheckoutForm.tsx` — order summary (original + discounted price), DPDPA consent checkbox (blocks submit if unchecked), promo code input with real-time validation; Submit button disabled until `termsAccepted === true`
- `apps/frontend/src/components/payments/PromoCodeInput.tsx` — debounced `GET /api/payments/promo/validate`; shows discount applied or error message inline
- `apps/frontend/src/components/payments/RazorpayCheckout.tsx` — loads Razorpay CDN script; opens checkout with `amountPaise` (post-discount); calls `/api/payments/status` on success/failure
- Update Sprint 5 `BookingStep4Confirm.tsx` to render `<CheckoutForm>` before opening Razorpay modal
- Update Sprint 5 `POST /api/sessions` to gate on plan quota

---

### Phase E: Subscription Plans + Billing (US3)

**Goal**: Data-driven plan cards; plan upgrades/downgrades via Razorpay Subscriptions; 7-day satisfaction guarantee tracking; quota enforcement; billing history page.

Deliverables:
- `apps/backend/src/services/subscription.service.ts`:
  - `createSubscription(userId, plan, termsAccepted, promoCode?)` — validates `termsAccepted`; resolves plan price from `plans` table; creates Razorpay subscription; writes `subscription_records` row
  - `handleSubscriptionWebhook(event)` — on first `subscription.charged` success: sets `guarantee_start_at = NOW()`; on `subscription.cancelled`: schedules downgrade to `discover` at `current_period_end`; on `subscription.charged.failed`: transitions to `past_due`
  - `cancelSubscription(userId)` — sets status=cancelled; returns `effectiveFrom = current_period_end`
  - `resetMonthlyQuota(userId)` — resets `profiles.monthly_sessions_used = 0`, updates `monthly_sessions_reset`
- `apps/backend/src/routes/payments.ts` — add:
  - `GET /api/payments/plans` — returns all `is_active` rows from `plans` table
  - `POST /api/payments/subscription/create` — requires `termsAccepted: true`; returns `guaranteeStartAt` (null until first payment)
  - `POST /api/payments/subscription/cancel` — returns `effectiveFrom`
  - `GET /api/payments/subscription` — returns `guaranteeStartAt`, `guaranteeExpiresAt` (= `guaranteeStartAt + 7 days`)
  - `GET /api/payments/billing-history`
- `apps/backend/src/jobs/monthly-quota-reset.ts` — BullMQ cron; resets `profiles.monthly_sessions_used`; idempotency key: `quota-reset:${year}-${month}`
- `apps/frontend/src/app/(app)/settings/billing/page.tsx` — Plan & Billing page; shows active plan (from `plans` table), `guaranteeExpiresAt` banner, billing history
- `apps/frontend/src/components/payments/PlanCard.tsx` — data from `GET /api/payments/plans`; shows price, session limit, features list, 7-day guarantee badge
- `apps/frontend/src/components/payments/PlanUpgradeModal.tsx` — shown on quota exceeded; includes DPDPA checkbox + promo code
- `apps/frontend/src/components/payments/BillingHistoryList.tsx`

---

### Phase F: Career Trajectory AI (US4)

**Goal**: Gemini generates 3–4 path options (Screen G); Riser selects one path which triggers milestones reveal (Screen G2); server-side tier gating; 7-day refinement cooldown; Rise page shows live AI data.

Deliverables:
- `libs/utils/src/trajectory-prompt.ts`:
  - `buildPathOptionsPrompt(profile)` — generates prompt for Gemini to return 3–4 path option cards
  - `buildMilestonesPrompt(profile, selectedPath)` — generates prompt for 4–6 milestones after path selection
  - `buildLegacyPrompt(lifterProfile)` — Lifter legacy trajectory prompt
  - All functions are pure (no side effects), testable without Gemini
- `apps/backend/src/services/trajectory.service.ts`:
  - `generatePathOptions(userId)` — calls Gemini with path options prompt; validates response via Zod; stores 3–4 rows in `trajectory_path_options`; returns `generationId`
  - `selectPath(userId, pathId)` — marks `is_selected=true`; triggers `generateMilestones()` async; returns `trajectoryStatus: 'generating'`
  - `generateMilestones(userId, pathId)` — calls Gemini with milestones prompt; validates; stores in `trajectory_milestones`; updates `career_trajectories.status = 'ready'`
  - `getTrajectory(userId)` — applies server-side gating: if `user.plan === 'discover'`, returns `CareerTrajectoryGated` (omits `skillGaps`, `yearBySalary`; milestone `description` and `skillsToDevelop` absent); otherwise returns `CareerTrajectoryFull`
  - `refineTrajectory(userId, req)` — enforces 7-day cooldown (`career_trajectories.last_refined_at`; Accelerate plan exempt); archives current trajectory; triggers new `generatePathOptions()`; updates `last_refined_at`
  - `getRefinementStatus(userId)` — returns `RefinementCooldownStatus` (canRefine, cooldownDays, nextRefineAt, isFirstRefinement)
  - `getLegacyTrajectory(lifterId)` — Lifter-facing legacy trajectory
- `apps/backend/src/routes/trajectory.ts`:
  - `GET /api/trajectory` — returns `TrajectoryResponse` (trajectory | null, pathOptions, refinementStatus, userPlan)
  - `GET /api/trajectory/paths` — returns current path options for authenticated Riser
  - `POST /api/trajectory/paths/:pathId/select` — selects path; returns `trajectoryStatus`
  - `POST /api/trajectory/refine` — validates cooldown server-side; 429 if within cooldown window
  - `GET /api/trajectory/refinement-status`
  - `GET /api/trajectory/legacy`
- `apps/frontend/src/components/trajectory/TrajectoryGenerating.tsx` — animated loading screen with cycling messages (e.g. "Analysing your skills…", "Mapping career paths…"); shown while `status === 'generating'`
- `apps/frontend/src/components/trajectory/TrajectoryPathCard.tsx` — one Screen G card: path name, match %, salary range, ROI indicator, timeline, skill gap count, effort level badge; selectable
- `apps/frontend/src/components/trajectory/TrajectoryPathGrid.tsx` — Screen G: renders 3–4 `TrajectoryPathCard` components side by side; handles selection and `POST /api/trajectory/paths/:id/select`
- `apps/frontend/src/components/trajectory/TrajectoryGatedOverlay.tsx` — rendered over gated milestone/skill gap sections when `isGated: true`; shows upgrade CTA with `upgradeCtaText`
- Update `apps/frontend/src/components/trajectory/TrajectoryMilestoneCard.tsx` — renders `TrajectoryMilestoneFull` (all fields) or `TrajectoryMilestoneGated` (shows `<TrajectoryGatedOverlay>` in place of description/skills)
- `apps/frontend/src/hooks/useTrajectoryPolling.ts` — polls `GET /api/trajectory` every 5s while `status === 'generating'`; stops on `'ready'` or `'failed'`; exposes `pathOptions`, `trajectory`, `refinementStatus`
- Update `apps/frontend/src/app/(app)/rise/page.tsx` — Screen G (path selection) when `pathOptions.length > 0 && !trajectory`; Screen G2 (milestones) when `trajectory` is ready; `<TrajectoryGenerating>` when `status === 'generating'`

---

### Phase G: Real 8-Signal Matching Algorithm (US5)

**Goal**: `computeMatchScore()` upgraded to 8 signals; Redis-cached; nightly batch job; Connect page uses real scores.

Deliverables:
- Update `libs/utils/src/match-score.ts` — extend from 5 to 8 signals using `MATCH_SIGNAL_WEIGHTS` constant; add `jaccardSimilarity()` helper for trajectory signal
- `apps/backend/src/services/matching.service.ts` — `computeAndCacheScore(riserId, lifterId)`, `getCachedScore(riserId, lifterId)`, `triggerRecompute(riserId, triggeredBy)`
- `apps/backend/src/jobs/match-score-nightly.ts` — fans out pair jobs for all Riser-Lifter combinations; idempotency key: `nightly:${date}`
- `apps/backend/src/jobs/match-score-pair.ts` — computes score for one pair, writes to DB + Redis; idempotency key: `pair:${riserId}:${lifterId}:${date}`
- `apps/backend/src/routes/matching.ts` — `POST /api/matching/recompute`
- Update `GET /api/connect/experts` (Sprint 4 route) to include `matchScore` + `matchBreakdown` from cache/fallback

---

### Phase H: Pulse AI Engine (US6)

**Goal**: Gemini generates up to 3 contextual insights per Home page load; replaces Priority Actions stub; Pub/Sub publishes trigger events.

Deliverables:
- `apps/backend/src/services/pulse.service.ts` — `generateInsights(userId, triggerEvent)`, `getActiveInsights(userId)`, `dismissInsight(userId, insightId)` — calls Gemini, validates response, stores in `pulse_insights`, enforces 3-card cap and quiet hours
- `apps/backend/src/jobs/pulse-deliver.ts` — BullMQ job handler; idempotency key: `user_id:insight_type:triggering_event_id`; calls `pulse.service.generateInsights()`
- `apps/backend/src/routes/pulse.ts` — `GET /api/pulse/insights`, `POST /api/pulse/insights/:id/dismiss`, `POST /api/pulse/events` (Pub/Sub push webhook with OIDC validation)
- Add Pub/Sub publish calls to existing event points: `session.service.ts` (session COMPLETED), `xp.service.ts` (streak milestone), `profile.service.ts` (profile updated)
- `apps/frontend/src/components/pulse/PulseInsightsPanel.tsx` — replaces Priority Actions section; renders up to 3 insight cards with dismiss button
- Update `apps/frontend/src/app/(app)/home/page.tsx` — swap static Priority Actions with `<PulseInsightsPanel>`

---

### Phase I: Polish & Cross-Cutting Concerns

**Goal**: Lighthouse ≥95 on all new/updated pages; coverage gates; rate limit verification; PII audit.

Deliverables:
- Lighthouse audits on `/settings/billing`, updated `/home`, updated `/rise`, updated `/connect`
- `@next/bundle-analyzer` — verify 3 new npm packages are backend-only (zero frontend bundle impact)
- Rate limit verification — all 5 new route groups return 429 + Retry-After at limit
- PII audit — grep all BullMQ job payloads and log statements for PII strings; verify clean
- Coverage gate — ≥80% backend business logic (xp-engine, badge-engine, lifter-metrics, match-score, payment webhook, pulse service); ≥70% frontend non-UI hooks
- Quickstart smoke tests — all 6 scenarios from `quickstart.md` pass against fresh seeded environment

---

## New npm Packages

| Package | Side | Purpose |
|---------|------|---------|
| `razorpay` | Backend only | Order creation, subscription management, HMAC webhook validation |
| `@google-cloud/vertexai` | Backend only | Gemini 2.5 Pro API for trajectory + Pulse AI |
| `@google-cloud/pubsub` | Backend only | Publishing Pub/Sub events for Pulse AI trigger |

**Frontend bundle impact**: Zero — all 3 packages are backend-only. Constitution IV preserved.

---

## Key Integration Points with Prior Sprints

| Sprint | Integration |
|--------|-------------|
| Sprint 2 | Onboarding `profiles.learning_preferences` used as learning style signal in matching |
| Sprint 3 | `trajectory_milestones` + `legacy_milestones` tables populated; `activity_feed` receives `level_up` + `badge_earned` events |
| Sprint 4 | `GET /api/connect/experts` extended with `matchScore`; `user_settings.timezone` for Pulse quiet hours; `profiles.availability` for availability alignment signal |
| Sprint 5 | `POST /api/sessions` gated behind `checkPlanQuota`; session COMPLETED triggers XP grant + badge check + Pub/Sub event; `in_app_notifications` used for Pulse push cap |

---

## Definition of Done

**Foundation**
- [ ] Migration `0006_ai_payments_gamification.ts` applied; all 9 new tables + 2 ALTERs created
- [ ] `plans` table seeded: discover (₹0, 1 session), rise (₹499, 5 sessions), accelerate (₹999, unlimited)
- [ ] `users.plan` FK references `plans.slug`; `subscription_records.plan` FK references `plans.slug`

**Gamification**
- [ ] XP grant idempotency verified: duplicate session completion → 0 additional XP
- [ ] Badge deduplication verified: same badge trigger → single badge row
- [ ] Streak multiplier applied correctly (1.0 / 1.2 / 1.5); daily cap of 500 XP enforced

**Payments**
- [ ] `GET /api/payments/plans` returns live data from `plans` table (no hardcoded plan values on frontend)
- [ ] DPDPA consent checkbox: order creation blocked (400) if `termsAccepted !== true`; `terms_accepted=true` written to `razorpay_orders`
- [ ] Promo code: `GET /api/payments/promo/validate` returns discount % or error; `discount_paise` applied before order creation; `uses_count` incremented atomically
- [ ] Razorpay order created server-side; `CheckoutForm` checkout opens within 3s
- [ ] Payment webhook HMAC validation rejects invalid signatures with 400
- [ ] Session created in PENDING state only after successful payment webhook

**Subscriptions**
- [ ] Discover tier quota (1 session/month) enforced at API level; returns 402 on excess
- [ ] Rise tier quota (5 sessions/month) enforced; resets on 1st of each month
- [ ] `guarantee_start_at` set on first successful `subscription.charged` webhook; `guaranteeExpiresAt = guaranteeStartAt + 7 days` surfaced on billing page
- [ ] Subscription cancellation: user kept on current plan until `current_period_end`; then downgraded to `discover`

**Career Trajectory AI**
- [ ] Gemini returns 3–4 path options (Screen G); each has path name, match %, salary range, ROI, timeline, skill gap count, effort level
- [ ] Riser can select one path; milestone generation starts immediately after selection
- [ ] 4–6 milestones generated within 60s; animated loading screen shown during generation
- [ ] Server-side gating verified: `discover` plan response omits `skillGaps`, `yearBySalary`, milestone `description`, milestone `skillsToDevelop`; `isGated: true` present on gated objects
- [ ] Refinement cooldown: first refinement immediate; subsequent refinements blocked for 7 days (rise); Accelerate plan exempt from cooldown; `POST /api/trajectory/refine` returns 429 within cooldown window
- [ ] `last_refined_at` updated on each refinement; previous trajectory archived

**Matching + Pulse**
- [ ] Match scores served from Redis in <200ms; fallback to synchronous compute on cache miss
- [ ] Pulse insights (≤3) appear on Home page within 2s; Priority Actions section replaced
- [ ] Quiet hours respected: push notifications held, not dropped

**Cross-Cutting**
- [ ] All BullMQ jobs idempotent, retryable (max 3), dead-lettered on exhaustion
- [ ] Zero PII in any job payload, log line, or audit trail
- [ ] All new backend routes rate-limited; return 429 + Retry-After
- [ ] Lighthouse ≥95 on all new/updated pages
- [ ] Test coverage ≥80% backend business logic; ≥70% frontend non-UI hooks
