# Data Model: Session Booking Flow, Video Sessions, Activity Feed, and Lifter Verification

**Feature**: 005-sessions-video-verification | **Date**: 2026-04-17  
**Migration**: `apps/backend/src/db/migrations/0005_sessions_video_verification.ts`

---

## Schema Changes Overview

| Change | Type | Table |
|--------|------|-------|
| Extend existing table | ALTER TABLE | `sessions` |
| Add admin flag | ALTER TABLE | `users` |
| New table | CREATE TABLE | `session_feedback` |
| New table | CREATE TABLE | `lifter_verifications` |
| New table | CREATE TABLE | `in_app_notifications` |

---

## 1. sessions (ALTER TABLE — extend existing)

**Existing columns (Sprint 1)**: `id`, `riser_id`, `lifter_id`, `status`, `created_at`, `scheduled_at`

**New columns added in Sprint 5:**

| Column | Type | Nullable | Constraint | Notes |
|--------|------|----------|------------|-------|
| `topic` | VARCHAR(200) | No | DEFAULT '' | Step 1 input; max 200 chars |
| `message` | TEXT | Yes | max 500 chars (enforced at service layer) | Step 3 optional note |
| `started_at` | TIMESTAMPTZ | Yes | — | Set when first participant joins |
| `ended_at` | TIMESTAMPTZ | Yes | — | Set when session is COMPLETED |
| `video_room_id` | VARCHAR(255) | Yes | — | 100ms room ID; set on SCHEDULED |
| `expires_at` | TIMESTAMPTZ | No | — | 48h after created_at; PENDING→CANCELLED deadline |

**Status enum** (existing column, values confirmed):

```
PENDING → SCHEDULED → IN_PROGRESS → COMPLETED
         ↓                ↓
      CANCELLED        CANCELLED (only from PENDING or SCHEDULED)
```

**Indexes added:**
```sql
CREATE INDEX idx_sessions_riser_status ON sessions(riser_id, status);
CREATE INDEX idx_sessions_lifter_status ON sessions(lifter_id, status);
CREATE INDEX idx_sessions_scheduled_at ON sessions(scheduled_at) WHERE status IN ('PENDING','SCHEDULED');
```

**Constraints:**
- `ended_at > started_at` — CHECK constraint enforced at service layer (not DB-level to allow null values)
- `expires_at = created_at + INTERVAL '48 hours'` — enforced at service layer on insert

---

## 2. users (ALTER TABLE — add admin flag)

| Column | Type | Nullable | Default | Notes |
|--------|------|----------|---------|-------|
| `is_admin` | BOOLEAN | No | false | Admin flag; seeded manually in Sprint 5 |

---

## 3. session_feedback (NEW TABLE)

Stores post-session feedback from both Riser and Lifter.

| Column | Type | Nullable | Constraint | Notes |
|--------|------|----------|------------|-------|
| `id` | UUID | No | PRIMARY KEY DEFAULT gen_random_uuid() | — |
| `session_id` | UUID | No | FK sessions(id) ON DELETE CASCADE | — |
| `author_user_id` | UUID | No | FK users(id) ON DELETE CASCADE | The person submitting feedback |
| `author_type` | VARCHAR(10) | No | CHECK IN ('riser', 'lifter') | Role of author at time of session |
| `star_rating` | SMALLINT | No | CHECK (star_rating BETWEEN 1 AND 5) | Required for both |
| `free_text` | TEXT | Yes | max 1000 chars enforced at service layer | Optional for both |
| `would_request_again` | BOOLEAN | Yes | — | Riser only; null for Lifter submissions |
| `riser_prepared` | BOOLEAN | Yes | — | Lifter only; null for Riser submissions |
| `created_at` | TIMESTAMPTZ | No | DEFAULT now() | — |

**Unique constraint**: `UNIQUE (session_id, author_user_id)` — prevents double submission.

**Indexes:**
```sql
CREATE INDEX idx_session_feedback_session ON session_feedback(session_id);
```

---

## 4. lifter_verifications (NEW TABLE)

One record per verification application. Multiple records possible over time (resubmissions after rejection).

| Column | Type | Nullable | Constraint | Notes |
|--------|------|----------|------------|-------|
| `id` | UUID | No | PRIMARY KEY DEFAULT gen_random_uuid() | — |
| `lifter_id` | UUID | No | FK users(id) ON DELETE CASCADE | — |
| `score` | SMALLINT | No | CHECK (score BETWEEN 0 AND 100) | Computed score at submission time |
| `score_breakdown` | JSONB | No | DEFAULT '{}' | See breakdown schema below |
| `status` | VARCHAR(20) | No | CHECK IN ('pending','approved','rejected','info_requested') | Current review status |
| `submitted_at` | TIMESTAMPTZ | No | DEFAULT now() | — |
| `reviewed_at` | TIMESTAMPTZ | Yes | — | Set when admin takes action |
| `reviewed_by` | UUID | Yes | FK users(id) | Admin user who reviewed; null until reviewed |

**score_breakdown JSONB schema:**
```jsonc
{
  "linkedin": 0 | 25,        // LinkedIn URL provided
  "bio": 0 | 20,             // Bio length 100-500 chars
  "experience": 0 | 10 | 15, // >10yr=15, 5-10yr=10, else=0
  "nodup": 0 | 15,           // No duplicate email (pass/fail)
  "expertise": 0 | 25        // expertise_areas.length >= 3
}
```

**Indexes:**
```sql
CREATE INDEX idx_lifter_verifications_lifter ON lifter_verifications(lifter_id);
CREATE INDEX idx_lifter_verifications_status ON lifter_verifications(status) WHERE status = 'pending';
```

**Active application rule:** Only one application with `status = 'pending'` or `status = 'approved'` allowed per lifter. Enforced at service layer before insert. Lifter may resubmit only when previous status is `'rejected'` or `'info_requested'`.

---

## 5. in_app_notifications (NEW TABLE)

Ephemeral notification records with read-state. Distinct from `activity_feed` (which is permanent history).

| Column | Type | Nullable | Constraint | Notes |
|--------|------|----------|------------|-------|
| `id` | UUID | No | PRIMARY KEY DEFAULT gen_random_uuid() | — |
| `user_id` | UUID | No | FK users(id) ON DELETE CASCADE | Recipient |
| `type` | VARCHAR(50) | No | CHECK IN (see types below) | Notification category |
| `payload` | JSONB | No | DEFAULT '{}' | Entity references only — NO PII |
| `read_at` | TIMESTAMPTZ | Yes | — | null = unread |
| `created_at` | TIMESTAMPTZ | No | DEFAULT now() | — |

**Notification types:**
```
session_request          — new PENDING session for a Lifter
session_accepted         — Riser: Lifter accepted the request
session_declined         — Riser: Lifter declined the request
session_cancelled        — Either party: session cancelled
session_reminder         — T-24h, T-1h, T-15m reminders
verification_approved    — Lifter: admin approved
verification_rejected    — Lifter: admin rejected
verification_info_req    — Lifter: admin requested more info
```

**payload examples** (no PII — entity IDs only):
```jsonc
// session_request
{ "sessionId": "uuid", "lifterId": "uuid", "riserId": "uuid" }
// session_reminder
{ "sessionId": "uuid", "reminderType": "1h" }
// verification_approved
{ "verificationId": "uuid", "lifterId": "uuid" }
```

**Indexes:**
```sql
CREATE INDEX idx_notifications_user_created ON in_app_notifications(user_id, created_at DESC);
CREATE INDEX idx_notifications_unread ON in_app_notifications(user_id) WHERE read_at IS NULL;
```

**Retention policy**: Notifications older than 90 days are hard-deleted by a scheduled maintenance job (Sprint 6). Soft-read state is preserved until deletion.

---

## 6. activity_feed (EXISTING TABLE — application-level changes only)

No schema migration needed. The `event_type` column is VARCHAR — new Sprint 5 event types are added at the application layer only.

**New event types added in Sprint 5:**

| event_type | Trigger | entity_type | entity_id |
|---|---|---|---|
| `session_completed` | Session → COMPLETED | `session` | session.id |
| `session_reminder` | Reminder job fires | `session` | session.id |
| `verification_approved` | Admin approves | `lifter_verification` | verification.id |
| `streak_milestone` | 7-day or 21-day streak | `user` | user.id |

---

## Entity Relationships Diagram (conceptual)

```
users (1) ──────────────── (many) sessions [riser_id FK]
users (1) ──────────────── (many) sessions [lifter_id FK]
sessions (1) ───────────── (0-2)  session_feedback
sessions (1) ───────────── (many) in_app_notifications [via payload.sessionId — no FK]
users (1) ──────────────── (many) lifter_verifications [lifter_id FK]
users (1) ──────────────── (many) in_app_notifications [user_id FK]
users (1) ──────────────── (1)    profiles [user_id FK] ← Sprint 4, availability used here
```

---

## Drizzle ORM Schema Files

| File | Table |
|------|-------|
| `apps/backend/src/db/schema/sessions.ts` | MODIFY — add 6 new columns |
| `apps/backend/src/db/schema/users.ts` | MODIFY — add is_admin column |
| `apps/backend/src/db/schema/session-feedback.ts` | NEW |
| `apps/backend/src/db/schema/lifter-verifications.ts` | NEW |
| `apps/backend/src/db/schema/in-app-notifications.ts` | NEW |
