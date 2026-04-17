# Data Model: Pulse AI Engine, Matching Algorithm, Career Trajectory AI, Gamification, and Razorpay Payments

**Feature**: 006-ai-payments-gamification | **Date**: 2026-04-17  
**Migration file**: `apps/backend/src/db/migrations/0006_ai_payments_gamification.ts`

---

## Schema Changes

### 1. ALTER TABLE `users` — Add plan column

```sql
ALTER TABLE users
  ADD COLUMN plan VARCHAR(10) NOT NULL DEFAULT 'free'
    CHECK (plan IN ('free', 'pro', 'pro_plus'));
```

**Drizzle**:
```ts
plan: varchar('plan', { length: 10 })
  .notNull()
  .default('free')
  .$type<'free' | 'pro' | 'pro_plus'>()
```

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
  created_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_razorpay_orders_user ON razorpay_orders(user_id, created_at DESC);
```

**`razorpay_payment_id` UNIQUE**: Prevents duplicate webhook processing (idempotency key for payment webhooks).

---

### 8. NEW TABLE: `subscription_records`

```sql
CREATE TABLE subscription_records (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan                       VARCHAR(10) NOT NULL
                             CHECK (plan IN ('free', 'pro', 'pro_plus')),
  razorpay_subscription_id   VARCHAR(50) UNIQUE,
  status                     VARCHAR(10) NOT NULL DEFAULT 'active'
                             CHECK (status IN ('active', 'cancelled', 'past_due')),
  current_period_start       TIMESTAMP WITH TIME ZONE,
  current_period_end         TIMESTAMP WITH TIME ZONE,
  created_at                 TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_subscription_user ON subscription_records(user_id, status);
```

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
free → pro       (subscription_created webhook, plan='pro')
free → pro_plus  (subscription_created webhook, plan='pro_plus')
pro → pro_plus   (upgrade flow)
pro → free       (cancellation processed at period end)
pro_plus → free  (cancellation processed at period end)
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
| `libs/constants/src/plans.ts` | `PLAN_SESSION_LIMITS`, `PLAN_FEATURES`, `PlanType` | Free=1, Pro=5, Pro+=Infinity session/month limits |
| `libs/constants/src/match-weights.ts` | `MATCH_SIGNAL_WEIGHTS` | 8-signal weights for matching algorithm |
| `libs/constants/src/pulse-types.ts` | `PULSE_INSIGHT_TYPES`, `QUIET_HOURS_START`, `QUIET_HOURS_END`, `MAX_DAILY_PUSH` | Pulse configuration constants |
