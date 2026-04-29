# Quickstart & Test Scenarios: Sessions, Video, Activity Feed, and Lifter Verification

**Feature**: 005-sessions-video-verification | **Date**: 2026-04-17  
**Seed file**: `apps/backend/src/db/seeds/sprint-5-sessions-verification.ts`

---

## Seed Data

### Users (extends Sprint 4 seed — add is_admin + update availability)

| seed_id | name | type | availability | verification_status | is_admin | notes |
|---------|------|------|-------------|---------------------|----------|-------|
| `riser-alex` | Alex Rivera | riser | — | n/a | false | Sprint 4 user; no changes |
| `lifter-carol` | Carol Smith | lifter | Mon–Fri 09:00–17:00 IST | approved | false | Sprint 4 user; ensure availability set |
| `lifter-james` | James Patel | lifter | Tue/Thu 10:00–16:00 IST | pending | false | Sprint 4 user; ensure availability set |
| `lifter-grace` | Grace Lee | lifter | Mon/Wed/Fri 14:00–18:00 IST | not_submitted | false | Sprint 4 user |
| `admin-user` | Admin User | riser | — | n/a | true | **NEW** — seeded with `is_admin = true`, email: admin@lyftrr.com |
| `riser-priya` | Priya Nair | riser | — | n/a | false | **NEW** for Sprint 5 |

### Sessions

| seed_id | riser | lifter | status | topic | scheduled_at | notes |
|---------|-------|--------|--------|-------|-------------|-------|
| `session-pending-1` | riser-alex | lifter-james | PENDING | "Breaking into product management" | now + 24h | Pending, within expiry window |
| `session-scheduled-1` | riser-alex | lifter-carol | SCHEDULED | "Negotiating senior IC role" | now + 2h | Join CTA visible in ~2h |
| `session-scheduled-soon` | riser-priya | lifter-carol | SCHEDULED | "Building a portfolio" | now + 8min | **Join CTA visible now** (within 10 min window) |
| `session-completed-1` | riser-alex | lifter-carol | COMPLETED | "Career pivot to fintech" | now - 3d | Completed; feedback prompt for both |
| `session-cancelled-1` | riser-priya | lifter-james | CANCELLED | "Resume review" | now - 1d | Declined by Lifter |

### Lifter Verifications

| seed_id | lifter | score | status | notes |
|---------|--------|-------|--------|-------|
| `verif-james-1` | lifter-james | 60 | pending | In admin review queue |
| `verif-grace-1` | lifter-grace | — | not_submitted | No application yet |

### Activity Events (for riser-alex)

Seed 12 events of mixed types in reverse chronological order:

1. `session_completed` — session-completed-1 (3 days ago)
2. `badge_earned` — "First Session" badge (3 days ago)
3. `level_up` — Explorer level (2 days ago)
4. `streak_milestone` — 7-day streak (1 day ago)
5. `milestone_reached` — "First Milestone" (1 day ago)
6–12: Mix of `badge_earned`, `session_completed`, `milestone_reached` events (4–14 days ago)

### In-App Notifications (for riser-alex)

| type | payload | read_at |
|------|---------|---------|
| `session_accepted` | `{ sessionId: session-scheduled-1 }` | null (unread) |
| `session_reminder` | `{ sessionId: session-scheduled-1, reminderType: '1h' }` | null (unread) |

---

## Test Scenarios

### US1 — Riser Submits a Session Request

**Smoke test:**
```bash
# 1. Get available slots for lifter-carol
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/sessions/slots?lifterId=<lifter-carol-id>&timezone=Asia%2FKolkata"
# Expect: array of CalendarSlot objects, at least 1 available slot in next 14 days

# 2. Create a session request
curl -X POST http://localhost:4000/api/sessions \
  -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"lifterId":"<lifter-carol-id>","topic":"Building executive presence","scheduledAt":"<slot-startAt>","message":"I have a VP presentation in 2 weeks"}'
# Expect: 201, session with status="PENDING", expiresAt = createdAt + 48h

# 3. Verify session in DB
# SELECT status, topic, message, expires_at FROM sessions WHERE riser_id = '<alex-id>' ORDER BY created_at DESC LIMIT 1;
# Expect: status=PENDING, topic="Building executive presence"

# 4. Verify notification delivered to lifter-carol
curl -H "Authorization: Bearer $LIFTER_CAROL_TOKEN" \
  "http://localhost:4000/api/notifications"
# Expect: notification of type=session_request
```

---

### US2 — Lifter Accepts a Session Request

**Smoke test:**
```bash
# Sign in as lifter-carol; visit /sessions page
curl -H "Authorization: Bearer $LIFTER_CAROL_TOKEN" \
  "http://localhost:4000/api/sessions?status=PENDING"
# Expect: session-pending-1 listed with Accept/Decline CTAs

# Accept session-pending-1
curl -X POST http://localhost:4000/api/sessions/<session-pending-1-id>/accept \
  -H "Authorization: Bearer $LIFTER_CAROL_TOKEN"
# Expect: 200, session.status="SCHEDULED", calendarDownloadUrl present

# Verify video_room_id was set
# SELECT status, video_room_id FROM sessions WHERE id='<session-pending-1-id>';
# Expect: status=SCHEDULED, video_room_id not null

# Verify both parties received session_accepted notification
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" "http://localhost:4000/api/notifications"
# Expect: notification of type=session_accepted
```

---

### US3 — Join Video Session

**Smoke test (requires session-scheduled-soon to be within 10 min window):**
```bash
# Get join token for riser-priya
curl -H "Authorization: Bearer $RISER_PRIYA_TOKEN" \
  "http://localhost:4000/api/sessions/<session-scheduled-soon-id>/join-token"
# Expect: 200, { roomId, authToken, peerId, role: "guest" }

# Get join token for lifter-carol
curl -H "Authorization: Bearer $LIFTER_CAROL_TOKEN" \
  "http://localhost:4000/api/sessions/<session-scheduled-soon-id>/join-token"
# Expect: 200, { role: "host" }

# Verify session transitions to IN_PROGRESS on first join
# SELECT status, started_at FROM sessions WHERE id='<session-scheduled-soon-id>';
# Expect: status=IN_PROGRESS, started_at IS NOT NULL
```

---

### US4 — Post-Session Feedback

**Smoke test (uses session-completed-1):**
```bash
# Submit Riser feedback
curl -X POST http://localhost:4000/api/sessions/<session-completed-1-id>/feedback \
  -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"starRating":4,"freeText":"Very practical advice on stakeholder management","wouldRequestAgain":true}'
# Expect: 201, feedback.authorType="riser", feedback.wouldRequestAgain=true

# Verify duplicate submission rejected
# (same request again)
# Expect: 409 "You have already submitted feedback for this session"

# Verify session_completed activity event
# SELECT * FROM activity_feed WHERE entity_id='<session-completed-1-id>' AND event_type='session_completed';
# Expect: 1-2 rows (one per participant)
```

---

### US5 — Activity Feed

**Smoke test:**
```bash
# Full feed page
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/activity?limit=20"
# Expect: 12 events, hasMore=false, reverse chronological order

# Sidebar (last 10 only)
curl -H "Authorization: Bearer $RISER_ALEX_TOKEN" \
  "http://localhost:4000/api/activity/sidebar"
# Expect: exactly 10 events (most recent)

# Empty state test — sign in as admin-user (no activity)
curl -H "Authorization: Bearer $ADMIN_TOKEN" \
  "http://localhost:4000/api/activity"
# Expect: events=[], hasMore=false
```

---

### US6 — Lifter Submits for Verification

**Smoke test (lifter-grace: no LinkedIn, bio=null, 6yr exp, 2 expertise areas):**
```bash
# Expected score: linkedin=0 + bio=0 + experience=10 + nodup=15 + expertise=0 = 25 → auto-rejected

curl -X POST http://localhost:4000/api/verification/submit \
  -H "Authorization: Bearer $LIFTER_GRACE_TOKEN"
# Expect: 201, autoDecision="rejected", newProfileStatus="rejected"
# score_breakdown: { linkedin:0, bio:0, experience:10, nodup:15, expertise:0, total:25 }

# Test auto-approve scenario (update lifter-grace's profile to have all fields):
# UPDATE profiles SET linkedin_url='https://linkedin.com/in/grace', bio='<100-500 char bio>',
#   years_experience=12, expertise_areas='["a","b","c"]' WHERE user_id='<grace-id>';
# Then: POST /api/verification/submit → expect score=100, autoDecision="approved"
```

---

### US7 — Admin Reviews Verification Queue

**Smoke test:**
```bash
# Get queue as admin
curl -H "Authorization: Bearer $ADMIN_TOKEN" \
  "http://localhost:4000/api/admin/verification"
# Expect: 200, items includes verif-james-1 (pending), total >= 1

# Approve verif-james-1
curl -X POST http://localhost:4000/api/admin/verification/<verif-james-1-id>/decision \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action":"approve","note":"Profile meets all requirements"}'
# Expect: 200, newStatus="approved", auditLogId present

# Verify audit_log entry
# SELECT * FROM audit_logs WHERE entity_id='<verif-james-1-id>' AND action='verification_approved';
# Expect: 1 row with actor_user_id=<admin-id>

# Verify lifter-james profile updated
# SELECT verification_status FROM profiles WHERE user_id='<james-id>';
# Expect: verification_status='approved'

# Non-admin blocked
curl -X GET http://localhost:4000/api/admin/verification \
  -H "Authorization: Bearer $RISER_ALEX_TOKEN"
# Expect: 403 Forbidden
```

---

### US8 — Session Reminders

**Smoke test:**
```bash
# Verify reminder jobs were enqueued when session-scheduled-1 became SCHEDULED
# (Check BullMQ dashboard or Redis directly)
# KEYS: session-reminder:session-scheduled-1:24h, :1h, :15m
# HGET bull:session-reminder:job:<jobId> data → should contain session_id and reminder_type

# Manually trigger T-1h job (integration test helper)
curl -X POST http://localhost:4000/api/test/trigger-reminder \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sessionId":"<session-scheduled-1-id>","reminderType":"1h"}'
# Expect: in_app_notifications created for both riser-alex and lifter-carol

# Verify idempotency — trigger same job again
# Expect: no new notifications created (same count as after first trigger)

# Verify no PII in job logs
# grep "session-scheduled-1" <job-log-output> | grep -i "email\|name\|phone"
# Expect: zero matches — only session_id and reminder_type appear
```

---

## Verification Score Examples

| Profile State | linkedin | bio | exp | nodup | expertise | Total | Decision |
|---|---|---|---|---|---|---|---|
| Fully complete | 25 | 20 | 15 | 15 | 25 | **100** | auto-approve |
| LinkedIn + 3 areas + 12yr | 25 | 0 | 15 | 15 | 25 | **80** | auto-approve |
| Bio only + 3 areas | 0 | 20 | 0 | 15 | 25 | **60** | manual review |
| Duplicate email | 25 | 20 | 15 | 0 | 25 | **85** → 0 | auto-reject (nodup fail = 0, total may still pass; nodup is additive not gating) |
| Minimal (email only) | 0 | 0 | 0 | 15 | 0 | **15** | auto-reject |

> **Note**: `nodup` is a component score (0 or 15), not a gate. A duplicate email subtracts 15pts from the total; it does not automatically reject.
