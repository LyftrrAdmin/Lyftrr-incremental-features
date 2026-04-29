# Quickstart & Test Scenarios: Pulse AI, Matching, Trajectory AI, Gamification, and Payments

**Feature**: 006-ai-payments-gamification | **Date**: 2026-04-17  
**Seed file**: `apps/backend/src/db/seeds/sprint-6-ai-payments.ts`

---

## Seed Data

### Users (extends Sprint 5 seed)

| seed_id | name | type | plan | xp_total | current_level | streak_days | notes |
|---------|------|------|------|----------|---------------|-------------|-------|
| `riser-alex` | Alex Rivera | riser | free | 490 | Starter | 6 | Near level threshold; 1 away from 7-day streak multiplier |
| `riser-priya` | Priya Nair | riser | pro | 1600 | Climber | 21 | 1.5x multiplier active; Pro plan |
| `lifter-carol` | Carol Smith | lifter | free | n/a | n/a | 12 | 25 sessions completed; Guide level |
| `lifter-james` | James Patel | lifter | free | n/a | n/a | 0 | 3 sessions; Mentor level |
| `admin-user` | Admin User | riser | free | 0 | Starter | 0 | is_admin=true |

### XP Grants (for riser-alex — near threshold testing)

| action_type | source_entity_id | xp_amount | multiplier | notes |
|-------------|-----------------|-----------|------------|-------|
| `session_complete` | `session-completed-1` | 100 | 1.0 | Sprint 5 session; already granted |
| `profile_update` | `2026-04-10` | 10 | 1.0 | Profile updated last week |

### Match Scores (pre-seeded in Redis + DB)

| riser_id | lifter_id | score | notes |
|----------|-----------|-------|-------|
| `riser-alex` | `lifter-carol` | 87 | High match — overlapping skills + industry |
| `riser-alex` | `lifter-james` | 34 | Low match — different industry, low engagement |
| `riser-priya` | `lifter-carol` | 72 | Medium match |

### Razorpay Orders (test mode)

| seed_id | user_id | status | amount_paise | notes |
|---------|---------|--------|--------------|-------|
| `order-paid-1` | `riser-alex` | paid | 250000 | ₹2,500; session-completed-1 |

### Pulse Insights (for riser-alex)

| insight_type | content.title | dismissedAt |
|--------------|---------------|-------------|
| `streak_celebration` | "You're 1 day away from a 7-day streak!" | null (active) |
| `session_prep` | "Your session with Carol is in 2 hours" | null (active) |

---

## Test Scenarios

### US1 — Gamification: XP Grant and Level Up

**Smoke test:**
```bash
# Simulate session completion for riser-alex (490 XP → 590 → Explorer level)
curl -X POST http://localhost:4000/api/sessions/<session-completed-1-id>/end \
  -H "Authorization: Bearer $RISER_ALEX_TOKEN"
# (Already COMPLETED — triggers XP grant via backend event)

# Verify XP state
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/gamification/xp"
# Expect: xpTotal=590, currentLevel="Explorer", recentGrants includes session_complete grant

# Verify level_up activity event
# SELECT * FROM activity_feed WHERE user_id='<alex-id>' AND event_type='level_up';
# Expect: 1 row with payload including new level "Explorer"

# Verify idempotency — trigger again
# POST same session end again → xpTotal still 590 (no duplicate grant)

# Verify badge awarded
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/gamification/badges"
# Expect: 'first_session' badge in earned array
```

---

### US2 — Payments: Session Payment via Razorpay

**Smoke test:**
```bash
# Check plan quota before booking
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/payments/plan-check"
# Expect: allowed=true, plan="free", sessionsUsed=0, sessionLimit=1

# Create Razorpay order
curl -X POST http://localhost:4000/api/payments/create-order \
  -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sessionBookingRef":"booking-ref-001"}'
# Expect: 201, { razorpayOrderId, amountPaise: 250000, currency: "INR" }

# Simulate payment success webhook (Razorpay test mode)
curl -X POST http://localhost:4000/api/payments/webhook \
  -H "Content-Type: application/json" \
  -H "x-razorpay-signature: <computed-hmac>" \
  -d '{"event":"payment.captured","payload":{"payment":{"entity":{"order_id":"<order-id>","id":"pay_test123","amount":250000}}}}'
# Expect: 200 {"status":"ok"}, session PENDING created, audit_log entry written

# Verify duplicate webhook idempotency
# POST same webhook again → 200 ok but no new session created
```

---

### US3 — Subscriptions: Plan Upgrade and Quota Enforcement

**Smoke test (riser-alex on Free plan):**
```bash
# Simulate 1 session already used this month — check quota block
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/payments/plan-check"
# Expect: allowed=false, upgradeRequired=true, upgradeMessage="Upgrade to Pro for 5 sessions/month"

# Get subscription status
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/payments/subscription"
# Expect: plan="free", sessionLimit=1, sessionsUsedThisMonth=1

# View billing history
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/payments/billing-history"
# Expect: events includes session_payment for order-paid-1
```

---

### US4 — Career Trajectory: AI Generation

**Smoke test (seed riser-alex with no trajectory):**
```bash
# GET trajectory — triggers generation (no trajectory exists)
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/trajectory"
# Expect: { trajectory: { status: "generating", milestones: [] }, canRefresh: false }

# Poll until ready (max 60s)
# Expect within 60s: status="ready", milestones array has 4–6 items
# Each milestone has: name, description, estimatedMonths, skillsToDevelop, recommendedActions, rationale

# Verify DB
# SELECT COUNT(*) FROM trajectory_milestones WHERE trajectory_id='<alex-trajectory-id>';
# Expect: 4–6 rows

# Test Gemini failure fallback — set env FORCE_GEMINI_FAIL=true, GET /api/trajectory
# Expect: status remains "generating"; no error shown in response
```

---

### US5 — Matching: Score Accuracy and Cache

**Smoke test:**
```bash
# Connect page — verify match scores included
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/connect/experts?sort=best_match"
# Expect: lifter-carol score=87, lifter-james score=34; sorted best first

# Cache timing
time curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/connect/experts"
# Expect: response time <200ms (scores from Redis cache)

# Recompute trigger
curl -X POST http://localhost:4000/api/matching/recompute \
  -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"triggeredBy":"profile_update"}'
# Expect: jobsEnqueued > 0

# Incomplete profile fallback (riser with no goal role set)
# Expect: matchScore=50 for all lifters, incompleteMessage present
```

---

### US6 — Pulse AI: Home Page Insights

**Smoke test:**
```bash
# Get insights for riser-alex (streak_celebration + session_prep seeded)
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/pulse/insights"
# Expect: insights array with ≤3 items, each having title/description/rationale/ctaUrl

# Dismiss an insight
curl -X POST http://localhost:4000/api/pulse/insights/<insight-id>/dismiss \
  -H "Authorization: Bearer $RISER_ALEX_TOKEN"
# Expect: { id, dismissedAt: <timestamp> }

# Idempotency — same insight_type + triggering_event_id does not re-deliver
# Expect: GET /api/pulse/insights does not re-include dismissed insight with same event ID

# Quiet hours — mock server time to 10:30PM IST, trigger push notification
# Expect: push notification HELD (not sent); in-page insight still shown
```

---

## Verification Score Examples (Sprint 6 Match Scores)

| Riser Profile | Lifter Profile | Expected Score | Key Driver |
|---------------|----------------|----------------|------------|
| Goal: VP Eng, Skills: leadership + system design | Expertise: engineering mgmt + system design, 15yr exp | ~85 | skill match 28 + experience 18 + role 14 |
| Goal: Product Manager, Skills: product strategy | Expertise: HR + recruitment | ~20 | low skill match, low role proximity |
| Incomplete profile (no goal role set) | Any Lifter | 50 (default) | Fallback score with prompt |
| Goal: Data Scientist, Skills: ML + Python | Expertise: data science + ML, available Mon-Fri | ~78 | high skill match + availability alignment |
