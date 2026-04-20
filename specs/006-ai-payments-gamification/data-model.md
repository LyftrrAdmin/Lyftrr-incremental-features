# Data Model: Pulse AI Engine, Matching Algorithm, Career Trajectory AI, Gamification, and Razorpay Payments

**Feature**: 006-ai-payments-gamification | **Date**: 2026-04-17 | **Updated**: 2026-04-20 (alignment pass)  
**Migration file**: `apps/backend/src/db/migrations/0006_ai_payments_gamification.ts`

---

## Schema Changes

### 1. NEW TABLE: `plans` — Data-driven plan definitions

```sql
CREATE TABLE plans (
  slug          VARCHAR(20) PRIMARY KEY,
  display_name  VARCHAR(50) NOT NULL,
  price_inr     INTEGER NOT NULL CHECK (price_inr >= 0),
  session_limit INTEGER,                     -- NULL = unlimited
  features      JSONB NOT NULL DEFAULT '[]',
  is_active     BOOLEAN NOT NULL DEFAULT true
);
```

**Seed data (applied in migration)**:
```sql
INSERT INTO plans (slug, display_name, price_inr, session_limit, features) VALUES
  ('discover',    'Discover',    0,   1, '["Explore 3-4 career trajectories","Preview trajectory summary","Monthly Career Pulse","Community peek","Starter badge"]'),
  ('rise',        'Rise',        499, 5, '["Full trajectory with details","AI-powered refinements","Week-by-week roadmap","Milestone tracking","Progress badges","Community access"]'),
  ('accelerate',  'Accelerate',  999, NULL, '["Everything in Rise","1:1 sessions with Lifters","Peer connections","Priority AI trajectory refresh","Advanced analytics","Legend track"]');
```

**Drizzle**:
```ts
export const plans = pgTable('plans', {
  slug:         varchar('slug', { length: 20 }).primaryKey(),
  displayName:  varchar('display_name', { length: 50 }).notNull(),
  priceInr:     integer('price_inr').notNull(),
  sessionLimit: integer('session_limit'),
  features:     jsonb('features').notNull().default([]),
  isActive:     boolean('is_active').notNull().default(true),
});
```

---

### 1a. ALTER TABLE `users` — Add plan FK column

```sql
ALTER TABLE users
  ADD COLUMN plan VARCHAR(20) NOT NULL DEFAULT 'discover'
    REFERENCES plans(slug);
```

**Drizzle**:
```ts
plan: varchar('plan', { length: 20 })
  .notNull()
  .default('discover')
  .references(() => plans.slug)
```

> **Note**: `plan` is a FK to `plans.slug`, not a hardcoded enum. Session limits and prices are read from the `plans` table at runtime.

---

### 2. ALTER TABLE `profiles` — Add monthly session tracking and lifter metrics

```sql
ALTER TABLE profiles
  ADD COLUMN monthly_sessions_used   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN monthly_sessions_reset  TIMESTAMP WITH TIME ZONE,
  ADD COLUMN lifter_level            VARCHAR(15),
  ADD COLUMN legacy_score            NUMERIC(5,2),
  ADD COLUMN return_rate             NUMERIC(5,2),
  ADD COLUMN value_created           NUMERIC(12,2) NOT NULL DEFAULT 0.00;
```

Notes:
- `monthly_sessions_used`: Incremented on session PENDING creation; reset at start of each calendar month by a cron-style expiry job.
- `monthly_sessions_reset`: Timestamp of last monthly reset.
- `lifter_level`: One of 'Mentor' | 'Guide' | 'Champion' | 'Legend'.
- `legacy_score`, `return_rate`: Recomputed on each session completion.
- `value_created`: Running sum; updated on each COMPLETED session.

---

### 3. NEW TABLE: `xp_grants`

```sql
CREATE TABLE xp_grants (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_type       VARCHAR(30) NOT NULL
                    CHECK (action_type IN (
                      'session_complete', 'feedback_received', 'profile_update',
                      'milestone_reached', 'referral', 'streak_bonus'
                    )),
  source_entity_id  VARCHAR(100) NOT NULL,
  xp_amount         INTEGER NOT NULL CHECK (xp_amount > 0),
  multiplier        NUMERIC(3,1) NOT NULL DEFAULT 1.0
                    CHECK (multiplier IN (1.0, 1.2, 1.5)),
  created_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

  UNIQUE (user_id, action_type, source_entity_id)
);

CREATE INDEX idx_xp_grants_user ON xp_grants(user_id, created_at DESC);
```

**Idempotency**: The UNIQUE constraint on `(user_id, action_type, source_entity_id)` is the single idempotency mechanism. `INSERT ON CONFLICT DO NOTHING` is used in the service layer.

---

### 4. NEW TABLE: `badges`

```sql
CREATE TABLE badges (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_type  VARCHAR(30) NOT NULL
              CHECK (badge_type IN (
                'first_session', 'five_sessions', 'ten_sessions',
                'first_milestone', 'first_streak', 'seven_day_streak',
                'twenty_one_day_streak', 'profile_complete',
                'first_review_given', 'referred_a_friend'
              )),
  awarded_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

  UNIQUE (user_id, badge_type)
);

CREATE INDEX idx_badges_user ON badges(user_id);
```

---

### 5. NEW TABLE: `match_scores`

```sql
CREATE TABLE match_scores (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  riser_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lifter_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score        INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  breakdown    JSONB NOT NULL,
  computed_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

  UNIQUE (riser_id, lifter_id)
);

CREATE INDEX idx_match_scores_riser ON match_scores(riser_id, score DESC);
```

**`breakdown` JSONB shape**:
```json
{
  "skillMatch": 28,
  "experienceRelevance": 16,
  "roleProximity": 12,
  "industryMatch": 8,
  "learningStyle": 7,
  "availabilityAlignment": 6,
  "engagementLevel": 4,
  "trajectorySimilarity": 1
}
```

**Redis cache**: Key `match:${riserId}:${lifterId}` → JSON `{ score, breakdown, computedAt }`. TTL: 25 hours. Populated by nightly batch and on-demand recompute.

---

### 6. NEW TABLE: `pulse_insights`

```sql
CREATE TABLE pulse_insights (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  insight_type        VARCHAR(30) NOT NULL
                      CHECK (insight_type IN (
                        'nudge', 'session_prep', 'progress_summary',
                        'match_suggestion', 'resource_recommendation',
                        'milestone_alert', 'streak_celebration', 'next_step_guidance'
                      )),
  triggering_event_id VARCHAR(100) NOT NULL,
  content             JSONB NOT NULL,
  delivered_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  dismissed_at        TIMESTAMP WITH TIME ZONE,

  UNIQUE (user_id, insight_type, triggering_event_id)
);

CREATE INDEX idx_pulse_insights_user ON pulse_insights(user_id, delivered_at DESC);
```

**`content` JSONB shape**:
```json
{
  "title": "Session tomorrow with Rajesh",
  "description": "Your session is in 23 hours — here are prep notes based on your goals.",
  "rationale": "Generated because you have a SCHEDULED session within 24 hours.",
  "ctaUrl": "/sessions/session-id-here",
  "ctaLabel": "View session"
}
```

---

### 7. NEW TABLE: `razorpay_orders`

```sql
CREATE TABLE razorpay_orders (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_booking_ref   VARCHAR(100),
  razorpay_order_id     VARCHAR(50) NOT NULL UNIQUE,
  razorpay_payment_id   VARCHAR(50) UNIQUE,
  amount_paise          INTEGER NOT NULL CHECK (amount_paise > 0),
  currency              CHAR(3) NOT NULL DEFAULT 'INR',
  status                VARCHAR(10) NOT NULL DEFAULT 'created'
                        CHECK (status IN ('created', 'paid', 'failed')),
  terms_accepted        BOOLEAN NOT NULL DEFAULT false,  -- DPDPA compliance
  promo_code            VARCHAR(50),
  discount_paise        INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  created_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_razorpay_orders_user ON razorpay_orders(user_id, created_at DESC);
```

**`razorpay_payment_id` UNIQUE**: Prevents duplicate webhook processing (idempotency key for payment webhooks).  
**`terms_accepted`**: MUST be `true` before a Razorpay order is created. The API rejects order creation requests where consent has not been recorded (FR-029b).  
**`promo_code` / `discount_paise`**: Populated after server-side promo validation. Discount is applied to `amount_paise` before order creation (FR-029c).

---

### 8. NEW TABLE: `subscription_records`

```sql
CREATE TABLE subscription_records (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan                       VARCHAR(20) NOT NULL REFERENCES plans(slug),
  razorpay_subscription_id   VARCHAR(50) UNIQUE,
  status                     VARCHAR(10) NOT NULL DEFAULT 'active'
                             CHECK (status IN ('active', 'cancelled', 'past_due')),
  current_period_start       TIMESTAMP WITH TIME ZONE,
  current_period_end         TIMESTAMP WITH TIME ZONE,
  guarantee_start_at         TIMESTAMP WITH TIME ZONE,  -- 7-day satisfaction guarantee window start
  created_at                 TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_subscription_user ON subscription_records(user_id, status);
```

**`plan`**: FK to `plans.slug` — not a hardcoded enum. Values: `'discover'`, `'rise'`, `'accelerate'`.  
**`guarantee_start_at`**: Set to `NOW()` on the first successful subscription payment webhook for this record. NULL until first payment confirmed (FR-029).

---

### 9. NEW TABLE: `trajectory_path_options`

```sql
CREATE TABLE trajectory_path_options (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  riser_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  generation_id   UUID NOT NULL,              -- groups 3-4 options from one generation run
  path_name       VARCHAR(100) NOT NULL,
  match_score_pct INTEGER NOT NULL CHECK (match_score_pct BETWEEN 0 AND 100),
  salary_min_inr  INTEGER NOT NULL,
  salary_max_inr  INTEGER NOT NULL,
  roi_indicator   VARCHAR(50) NOT NULL,        -- e.g. "3.2x ROI"
  timeline_months INTEGER NOT NULL,
  skill_gap_count INTEGER NOT NULL,
  effort_level    VARCHAR(10) NOT NULL CHECK (effort_level IN ('low', 'medium', 'high')),
  is_selected     BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trajectory_paths_riser ON trajectory_path_options(riser_id, generation_id);
```

**`generation_id`**: UUID generated per AI call — groups the 3–4 path options produced in one Gemini run. When a Riser selects a path, `is_selected = true` and the `trajectory_milestones` rows are generated for that path only.

---

### 10. ALTER TABLE `career_trajectories` — Add refinement tracking

```sql
ALTER TABLE career_trajectories
  ADD COLUMN last_refined_at  TIMESTAMP WITH TIME ZONE,
  ADD COLUMN selected_path_id UUID REFERENCES trajectory_path_options(id);
```

**`last_refined_at`**: Server-side cooldown enforcement. NULL = never refined. 7-day cooldown measured from this timestamp (Accelerate plan users exempt — FR-036).  
**`selected_path_id`**: FK to the `trajectory_path_options` row the Riser chose.

---

### 11. NEW TABLE: `promo_codes`

```sql
CREATE TABLE promo_codes (
  code        VARCHAR(50) PRIMARY KEY,
  discount_pct INTEGER NOT NULL CHECK (discount_pct BETWEEN 1 AND 100),
  max_uses    INTEGER NOT NULL DEFAULT 1,
  uses_count  INTEGER NOT NULL DEFAULT 0,
  expires_at  TIMESTAMP WITH TIME ZONE,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
```

**Management**: Promo codes are created/deactivated by ops directly in the DB in Sprint 6. An admin UI is out of scope.  
**Validation flow**: `GET /api/payments/promo/validate?code=X` checks `is_active`, `uses_count < max_uses`, `expires_at > NOW()` and returns `discount_pct`. `uses_count` is incremented atomically on order creation.

---

## Existing Tables Referenced (No Schema Change)

| Table | Sprint | Used for |
|-------|--------|----------|
| `trajectory_milestones` | Sprint 3 | AI-generated career milestones written by Sprint 6 |
| `legacy_milestones` | Sprint 3 | AI-generated Lifter legacy milestones written by Sprint 6 |
| `audit_logs` | Sprint 1 | Payment + subscription events; verification decisions |
| `activity_feed` | Sprint 3 | `level_up`, `badge_earned`, `verification_approved` events |
| `profiles` | Sprint 1+ | XP total, current_level, lives_impacted, streak data |
| `user_settings` | Sprint 4 | `timezone` for Pulse quiet hours |
| `sessions` | Sprint 5 | Status transitions; XP grant triggers |
| `session_feedback` | Sprint 5 | `star_rating` for Lifter engagement signal |
| `in_app_notifications` | Sprint 5 | Pulse notification delivery |

---

## State Transitions

### Razorpay Order Lifecycle

```
created → paid      (payment.captured webhook)
created → failed    (payment.failed webhook)
paid    → (terminal — no transitions)
```

### Subscription Status Lifecycle

```
active → cancelled   (subscription.cancelled webhook)
active → past_due    (subscription.charged.failed webhook, after retries)
past_due → active    (subscription.charged.success webhook — payment recovered)
past_due → cancelled (3 Razorpay retry cycles exhausted)
```

### User Plan Lifecycle

```
discover → rise         (subscription_created webhook, plan='rise')
discover → accelerate   (subscription_created webhook, plan='accelerate')
rise → accelerate       (upgrade flow)
rise → discover         (cancellation processed at period end)
accelerate → discover   (cancellation processed at period end)
```

### Trajectory Generation Lifecycle

```
[no trajectory] → generating  (Riser visits Rise page for first time)
generating      → ready        (Gemini returns valid 3-4 path options; stored in trajectory_path_options)
ready           → [path selected] → milestones generated  (Riser selects path on Screen G)
ready           → generating   (Riser requests refinement; last_refined_at updated)
generating      → failed       (Gemini timeout/error; previous trajectory shown)
failed          → generating   (manual retry)
```

---

## New BullMQ Job Types

| Job Name | Queue | Idempotency Key | Trigger |
|----------|-------|-----------------|---------|
| `xp-grant` | `gamification` | `user_id:action_type:source_entity_id` | session.COMPLETED, feedback submitted, profile updated |
| `badge-check` | `gamification` | `user_id:badge_type:trigger_date` | After each XP grant |
| `match-score-nightly` | `matching` | `nightly:${date}` | Cron — every night at 2AM IST |
| `match-score-pair` | `matching` | `pair:${riserId}:${lifterId}:${date}` | Fanned out by nightly job or real-time trigger |
| `pulse-deliver` | `pulse` | `user_id:insight_type:triggering_event_id` | Pub/Sub push webhook |
| `monthly-quota-reset` | `billing` | `quota-reset:${year}-${month}` | Cron — 1st of each month at midnight IST |

---

## Constants Files (Sprint 6 additions)

| File | Exports | Purpose |
|------|---------|---------|
| `libs/constants/src/badges.ts` | `BADGE_DEFINITIONS`, `BADGE_TRIGGERS`, `BadgeType` | Badge criteria and display metadata |
| `libs/constants/src/xp-levels.ts` *(update)* | `STREAK_MULTIPLIERS`, `DAILY_XP_CAP`, `SESSION_COMPLETE_XP`, `XP_LEVELS` | Streak multiplier values, daily cap constant |
| `libs/constants/src/plans.ts` | `PLAN_REFINEMENT_COOLDOWN_DAYS` (=7), `TRAJECTORY_EFFORT_LEVELS`, `PlanSlug` | Refinement cooldown constant; plan slug type sourced from DB seed |
| `libs/constants/src/match-weights.ts` | `MATCH_SIGNAL_WEIGHTS` | 8-signal weights for matching algorithm |
| `libs/constants/src/pulse-types.ts` | `PULSE_INSIGHT_TYPES`, `QUIET_HOURS_START`, `QUIET_HOURS_END`, `MAX_DAILY_PUSH` | Pulse configuration constants |
