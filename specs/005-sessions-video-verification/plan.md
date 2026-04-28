# Implementation Plan: Session Booking Flow, Video Sessions, Activity Feed, and Lifter Verification

**Feature**: 005-sessions-video-verification | **Sprint**: 5 | **Date**: 2026-04-17  
**Branch**: `spec-kit/v2`  
**Spec**: [spec.md](./spec.md)

---

## Technical Context

### Stack Used

| Layer | Technology | Sprint 5 Change |
|---|---|---|
| Frontend | Next.js App Router, React 19, Tailwind 4, Zustand, React Query | `@100mslive/react-sdk` (NEW — video room only) |
| Backend | Express + TypeScript on Cloud Run | No new packages |
| Database | PostgreSQL (Cloud SQL) + Drizzle ORM | 4 schema changes (see data-model.md) |
| Queue | Redis + BullMQ | 2 new job types: `session-reminder`, `session-expiry` |
| Video | 100ms (REST API + React SDK) | First active use in Sprint 5 |
| Auth | Clerk + auth adapter layer | `requireAdmin()` middleware (uses `users.is_admin`) |
| Shared Types | `libs/types` | 5 new Zod schema files |
| Shared Utils | `libs/utils` | `computeAvailableSlots()`, `computeVerificationScore()`, `generateIcsContent()` |
| Shared Constants | `libs/constants` | `session-reminders.ts`, `verification-scoring.ts` |

### New npm Packages

| Package | Side | Justification |
|---|---|---|
| `@100mslive/react-sdk` | Frontend only (dynamic import to `/sessions/[id]/room` route) | Official 100ms React SDK with typed hooks — replaces ~500 lines of raw WebRTC state management |

All other Sprint 5 functionality implemented with existing stack. No new backend packages.

### New Database Objects

| Object | Type | Notes |
|---|---|---|
| `sessions` (6 new columns) | ALTER TABLE | `topic`, `message`, `started_at`, `ended_at`, `video_room_id`, `expires_at` |
| `users.is_admin` | ALTER TABLE | Boolean flag; default false |
| `session_feedback` | New table | Unique on (session_id, author_user_id) |
| `lifter_verifications` | New table | score_breakdown JSONB |
| `in_app_notifications` | New table | Polling-based; separate from activity_feed |

Migration file: `apps/backend/src/db/migrations/0005_sessions_video_verification.ts`

### New API Route Groups

| File | Endpoints |
|---|---|
| `sessions.ts` | GET /sessions, POST /sessions, GET /sessions/:id, POST /sessions/:id/accept, POST /sessions/:id/decline, GET /sessions/:id/join-token, POST /sessions/:id/end, GET /sessions/slots |
| `feedback.ts` | POST /sessions/:id/feedback |
| `notifications.ts` | GET /notifications, PATCH /notifications/read |
| `activity.ts` | GET /activity, GET /activity/sidebar |
| `verification.ts` | POST /verification/submit, GET /verification/status |
| `admin/verification.ts` | GET /admin/verification, POST /admin/verification/:id/decision |

---

## Constitution Check

| Principle | Status | Compliance Notes |
|---|---|---|
| I — Impact Over Revenue | ✅ | "Request a session" (not "book"), "session value" (not "price"), "lives impacted" in Lifter stats. No transactional language in any notification copy. |
| II — AI Enhances, Never Replaces | ✅ N/A | No AI features in Sprint 5. Verification scoring is deterministic heuristics, not AI. |
| III — Three User Types — No Assumptions | ✅ | `/sessions` page is role-aware: Lifters see Accept/Decline CTAs on PENDING requests; Risers see status indicators. Dual users: checked against both riser_id and lifter_id when querying sessions. Admin users: `is_admin` flag is independent of user type. |
| IV — Mobile-First, India-Optimised | ✅ | 100ms selected for India PoPs. `@100mslive/react-sdk` dynamically imported — zero bundle impact on non-video routes. Video room page has dedicated budget. All new pages target Lighthouse ≥95. In-call chat: bottom sheet on mobile. |
| V — Config-Driven Navigation | ✅ | `/sessions`, `/activity`, `/admin/verification` added to `nav.config.ts`. No nav component modified directly. |
| VI (Design Tokens) | ✅ | Session status badge colours use existing tokens: `accent-gold` (PENDING), `accent-cyan` (SCHEDULED/IN_PROGRESS), `accent-green` (COMPLETED), `accent-red` (CANCELLED). No hardcoded hex values. |
| VII (Data Integrity + ORM) | ✅ | All DB access via Drizzle ORM. Session state transitions in `db.transaction()` to prevent partial writes. `in_app_notifications` has no ORM update/delete on payload — append-only write path. `audit_logs` written for all admin verification actions. |
| VIII — Compliance-First | ✅ | `in_app_notifications.payload` MUST NOT contain PII (entity IDs only — see data-model.md). Job logs contain only `session_id` and `reminder_type` (no names, emails). Admin email visible in admin-only API response only. Audit log for every admin decision. `lifter_verifications` deleted on account deletion (GDPR erasure). |
| IX — Graceful Degradation | ✅ | 100ms room creation failure: retry up to 3 times with backoff; if all fail, session stays SCHEDULED with `video_room_id = null` + alert raised. Join attempt on null room_id: show "Retry joining" CTA. Audio-only fallback at <1 Mbps via 100ms SDK degradation event. Blank screen never shown (error boundaries on all new pages). |
| X — Shared Type Contracts | ✅ | 6 contract files in `specs/005-sessions-video-verification/contracts/`. All types added to `libs/types/src/` as Zod schemas. Backend validates all incoming bodies. Frontend imports from `libs/types` — no duplicate definitions. |
| XI — Background Job Design | ✅ | `session-reminder`: idempotent via BullMQ `jobId`, max 3 retries, exponential backoff, dead-letter queue + alert. `session-expiry`: same pattern. No PII in job logs. Job payload schema versioned: `version: 1` field on all job payloads. |
| XII — Rate Limiting | ✅ | POST /sessions: 20 req/min per user (constitution XII session booking tier). GET /sessions/slots: 60 req/min per user. POST /sessions/:id/feedback: 10 req/min per user. GET /notifications: 120 req/min per user (polling). Admin endpoints: 30 req/min per admin. |
| XIII — Clean Code | ✅ | `computeAvailableSlots()` decomposed into `expandWeeklySchedule()` + `subtractBookedSlots()`. Session state machine: `transitionSession(id, toStatus, actorId)` handles all validation + side-effects. Verification scoring: 5 named sub-functions. `generateIcsContent()` is a pure template function. |
| XIV — TDD (Non-Negotiable) | ✅ | All tests written FIRST. Session state machine unit tests before `transitionSession()`. Verification score unit tests before `computeVerificationScore()`. Calendar slot unit tests before `computeAvailableSlots()`. All API integration tests before route implementations. Coverage targets: ≥80% backend, ≥70% frontend non-UI logic. |

---

## Project Structure

```
apps/
  backend/
    src/
      db/
        migrations/
          0005_sessions_video_verification.ts      ← NEW
        schema/
          sessions.ts                              ← MODIFY (6 new columns)
          users.ts                                 ← MODIFY (is_admin column)
          session-feedback.ts                      ← NEW
          lifter-verifications.ts                  ← NEW
          in-app-notifications.ts                  ← NEW
        seeds/
          sprint-5-sessions-verification.ts        ← NEW
      routes/
        sessions.ts                                ← NEW
        feedback.ts                                ← NEW
        notifications.ts                           ← NEW
        activity.ts                                ← NEW (replaces Sprint 3 stub)
        verification.ts                            ← NEW
        admin/
          verification.ts                          ← NEW
      services/
        session.service.ts                         ← NEW
        feedback.service.ts                        ← NEW
        notification.service.ts                    ← NEW
        activity.service.ts                        ← NEW (extends Sprint 3)
        verification.service.ts                    ← NEW
        calendar-slots.service.ts                  ← NEW (wraps utils function)
        video.service.ts                           ← NEW (100ms REST API calls)
      jobs/
        session-reminder.ts                        ← NEW (BullMQ job handler)
        session-expiry.ts                          ← NEW (BullMQ job handler)
      middleware/
        require-admin.ts                           ← NEW
        rate-limit.ts                              ← MODIFY (new endpoint tiers)

  frontend/
    src/
      app/
        (app)/
          sessions/
            page.tsx                               ← NEW (unified list, role-aware)
            error.tsx                              ← NEW
            request/
              [lifterId]/
                page.tsx                           ← NEW (booking flow)
                error.tsx                          ← NEW
            [sessionId]/
              page.tsx                             ← NEW (session detail + join CTA)
              error.tsx                            ← NEW
              room/
                page.tsx                           ← NEW (video room — dynamic import)
                error.tsx                          ← NEW
          activity/
            page.tsx                               ← NEW (full feed)
            error.tsx                              ← NEW
          admin/
            verification/
              page.tsx                             ← NEW
              error.tsx                            ← NEW
      components/
        sessions/
          SessionCard.tsx                          ← NEW
          SessionStatusBadge.tsx                   ← NEW
          BookingFlow.tsx                          ← NEW (stepper shell)
          BookingStep1Topic.tsx                    ← NEW
          BookingStep2Calendar.tsx                 ← NEW
          BookingStep3Message.tsx                  ← NEW
          BookingStep4Confirm.tsx                  ← NEW
          BookingSuccess.tsx                       ← NEW
          TimezoneSelector.tsx                     ← NEW
          CalendarGrid.tsx                         ← NEW
        video/
          VideoRoom.tsx                            ← NEW (wraps @100mslive/react-sdk)
          VideoTile.tsx                            ← NEW
          VideoControls.tsx                        ← NEW
          InCallChat.tsx                           ← NEW
          SessionTimer.tsx                         ← NEW
          AudioOnlyBanner.tsx                      ← NEW
          FeedbackModal.tsx                        ← NEW (post-session)
        activity/
          ActivityFeedItem.tsx                     ← NEW
          ActivityFeedList.tsx                     ← NEW
          ActivityFeedSidebar.tsx                  ← MODIFY (replaces Sprint 3 stub)
        verification/
          VerificationStatusBadge.tsx              ← NEW
          VerificationCTA.tsx                      ← NEW (on profile/settings)
        admin/
          AdminVerificationCard.tsx                ← NEW
          AdminScoreBreakdown.tsx                  ← NEW
      hooks/
        useSessionPolling.ts                       ← NEW (React Query refetchInterval:30s)
        useNotificationPolling.ts                  ← NEW (React Query refetchInterval:30s)
        useMediaBandwidth.ts                       ← NEW (100ms bandwidth detection)
      config/
        nav.config.ts                              ← MODIFY (add /sessions, /activity, /admin/verification)

libs/
  types/
    src/
      sessions.ts                                  ← NEW (Zod schemas from sessions-api.ts)
      feedback.ts                                  ← NEW (Zod schemas from feedback-api.ts)
      notifications.ts                             ← NEW (Zod schemas from notifications-api.ts)
      activity.ts                                  ← NEW (Zod schemas from activity-api.ts)
      verification.ts                              ← NEW (Zod schemas from verification-api.ts)
      index.ts                                     ← MODIFY (re-export new files)
  utils/
    src/
      calendar-slots.ts                            ← NEW (computeAvailableSlots — pure fn)
      verification-score.ts                        ← NEW (computeVerificationScore — pure fn)
      ics-generator.ts                             ← NEW (generateIcsContent — pure fn)
      index.ts                                     ← MODIFY (export new functions)
  constants/
    src/
      session-reminders.ts                         ← NEW (REMINDER_TYPES, REMINDER_OFFSETS)
      verification-scoring.ts                      ← NEW (SCORE_WEIGHTS, thresholds)
```

---

## Implementation Phases

### Phase A — Shared Foundation (Prerequisite for all phases)

1. Write `libs/constants/src/session-reminders.ts`:
   - `REMINDER_TYPES = ['24h', '1h', '15m'] as const`
   - `REMINDER_OFFSETS = { '24h': -86400000, '1h': -3600000, '15m': -900000 }`

2. Write `libs/constants/src/verification-scoring.ts`:
   - `SCORE_WEIGHTS = { linkedin: 25, bio: 20, experience_senior: 15, experience_mid: 10, nodup: 15, expertise: 25 }`
   - `AUTO_APPROVE_THRESHOLD = 80`, `AUTO_REJECT_THRESHOLD = 30`

3. Write **failing** unit tests for `libs/utils/src/calendar-slots.ts`:
   - `computeAvailableSlots(availability, bookedSessions, timezone, windowDays)` → `CalendarSlot[]`
   - Test: empty availability → empty array; standard Mon-Fri 9-5 → correct slot count; booked slot removed

4. Write **failing** unit tests for `libs/utils/src/verification-score.ts`:
   - `computeVerificationScore(lifterProfile)` → `{ score, breakdown }`
   - Test all 6 boundary conditions: all-zero, all-max (100), partial scores, duplicate email (0 for nodup)

5. Implement `computeAvailableSlots()` and `computeVerificationScore()` — make tests pass.

6. Write `libs/utils/src/ics-generator.ts`:
   - `generateIcsContent(session, riserName, lifterName)` → RFC 5545 string
   - Unit test: output contains DTSTART, DTEND, UID = `session-{id}@lyftrr.com`

7. Write Zod schema files in `libs/types/src/`: `sessions.ts`, `feedback.ts`, `notifications.ts`, `activity.ts`, `verification.ts`

8. Write Drizzle schema modifications:
   - `apps/backend/src/db/schema/sessions.ts` — 6 new columns
   - `apps/backend/src/db/schema/users.ts` — is_admin column
   - New schema files: `session-feedback.ts`, `lifter-verifications.ts`, `in-app-notifications.ts`

9. Write and run migration `0005_sessions_video_verification.ts`

10. Update `nav.config.ts`: add `/sessions` (all roles), `/activity` (all roles), `/admin/verification` (admin only — rendered conditionally by `is_admin`).

**Exit criteria**: All utility unit tests green. Migration runs cleanly. `npx drizzle-kit generate` succeeds with no conflicts.

---

### Phase B — Session Booking Flow (US1)

**Backend:**

1. Write **failing** integration tests for:
   - `GET /api/sessions/slots?lifterId=&timezone=` — correct slots, empty when no availability, excludes booked
   - `POST /api/sessions` — 201 PENDING, 409 slot conflict, 400 topic too long, 401 unauth
   - `GET /api/sessions` — returns user's sessions (as riser or lifter), filtered by status

2. Implement `session.service.ts`:
   - `getAvailableSlots(lifterId, viewerTimezone, windowDays)` → calls `computeAvailableSlots()` from utils
   - `createSession(riserId, lifterId, topic, scheduledAt, message)`:
     - Validate slot is still available (re-check to prevent race conditions)
     - INSERT sessions row with `status='PENDING'`, `expires_at = now + 48h`
     - Call `writeNotification(lifterId, 'session_request', { sessionId, riserId })`
     - Return session with participant data

3. Implement `sessions.ts` route with:
   - `GET /api/sessions/slots` — 60 req/min rate limit
   - `POST /api/sessions` — 20 req/min (constitution XII session booking tier)
   - `GET /api/sessions` — paginated, filterable by status

**Frontend:**

1. Write `BookingStep1Topic.tsx` — free text input (max 200), expertise tag chips, character counter
2. Write `TimezoneSelector.tsx` — `<select>` driven by `Intl.supportedValuesOf('timeZone')`, defaults to `Intl.DateTimeFormat().resolvedOptions().timeZone`
3. Write `CalendarGrid.tsx` — renders 14-day grid of `CalendarSlot` cards; greyed-out unavailable slots
4. Write `BookingStep2Calendar.tsx` — wraps CalendarGrid + TimezoneSelector
5. Write `BookingStep3Message.tsx` — optional textarea (max 500), character counter, prompt copy
6. Write `BookingStep4Confirm.tsx` — summary card + "Submit Request" CTA
7. Write `BookingSuccess.tsx` — post-submission confirmation state (step 5)
8. Write `BookingFlow.tsx` — stepper shell: manages step state (1–5), back button, progress bar
9. Write `sessions/request/[lifterId]/page.tsx` — server component loads Lifter data; renders `BookingFlow`
10. Write `sessions/request/[lifterId]/error.tsx`

**Exit criteria**: US1 acceptance scenarios 1–9 pass. Session created in DB with PENDING status. Lifter receives in-app notification.

---

### Phase C — Accept / Decline + Session Expiry + Reminders (US2 + US8)

**Backend:**

1. Write **failing** integration tests for:
   - `POST /api/sessions/:id/accept` — PENDING→SCHEDULED, 100ms room created, notifications sent
   - `POST /api/sessions/:id/decline` — PENDING→CANCELLED, Riser notified
   - `GET /api/sessions/:id` — full session detail with calendarDownloadUrl + canJoin flag
   - `GET /api/sessions/:id/calendar` — returns ICS file download

2. Implement `video.service.ts`:
   - `createVideoRoom(sessionId)` → calls 100ms Management API → returns `room_id`
   - Retry up to 3 times with exponential backoff on failure
   - If all retries fail: log alert (no PII), set `video_room_id = null`, continue (session stays SCHEDULED)

3. Implement `transitionSession(sessionId, toStatus, actorId)` in `session.service.ts`:
   - Validate transition is legal (state machine rules from spec)
   - Run in `db.transaction()`:
     - UPDATE sessions.status
     - Set `started_at`, `ended_at`, `video_room_id` as appropriate
     - Write side effects (notifications, activity events, XP)
   - On SCHEDULED: call `video.service.createVideoRoom()`, enqueue reminder jobs, enqueue expiry job
   - On CANCELLED: remove pending reminder + expiry jobs from BullMQ queue

4. Write **failing** unit tests for `session-reminder.ts` job handler:
   - Happy path: creates 2 in_app_notifications (riser + lifter)
   - Idempotency: second execution → no new notifications
   - Cancelled session: job exits cleanly without notification

5. Implement `session-reminder.ts` BullMQ job handler
6. Implement `session-expiry.ts` BullMQ job handler (PENDING → CANCELLED after 48h)
7. Implement `GET /api/sessions/:id/calendar` — returns ICS via `generateIcsContent()`

**Frontend:**

1. Write `SessionStatusBadge.tsx` — gold/PENDING, cyan/SCHEDULED, green/COMPLETED, red/CANCELLED tokens
2. Write `SessionCard.tsx` — avatar pair, topic, date/time (local TZ), status badge, action CTAs
3. Write `sessions/page.tsx` — role-aware: Lifters see Accept/Decline on PENDING; Risers see status only
4. Write `sessions/[sessionId]/page.tsx` — detail view with "Join session" CTA (visible in 10-min window)
5. Write `useSessionPolling.ts` — React Query `useQuery` with `refetchInterval: 30_000`
6. Wire up `sessions/page.tsx` to use `useSessionPolling` for live status updates

**Exit criteria**: US2 acceptance scenarios 1–4 pass. US8 reminder jobs enqueued, idempotency verified. ICS download works.

---

### Phase D — Video Session (US3)

**Backend:**

1. Write **failing** integration tests for:
   - `GET /api/sessions/:id/join-token` — 200 with valid token, 403 if not participant, 400 if not SCHEDULED/IN_PROGRESS
   - `POST /api/sessions/:id/end` — COMPLETED, XP awarded, feedback prompted

2. Implement `video.service.generateParticipantToken(sessionId, userId)`:
   - Determine role: `lifter_id === userId ? 'host' : 'guest'`
   - Call 100ms auth-token API
   - On first join (session still SCHEDULED): transition to IN_PROGRESS, record `started_at`

3. Implement `POST /api/sessions/:id/end`:
   - Transition IN_PROGRESS → COMPLETED
   - Record `ended_at`
   - Award XP to Riser via existing gamification logic from Sprint 2/3
   - Increment `profiles.lives_impacted` for Lifter
   - Create `session_completed` activity feed event for both users

**Frontend:**

1. Install `@100mslive/react-sdk` (dev + prod dependency, frontend only)
2. Write `VideoTile.tsx` — renders a single participant's video track using `useVideo` hook
3. Write `VideoControls.tsx` — mute (toggle audio), camera-off (toggle video), end-call button
4. Write `SessionTimer.tsx` — counts up from 0 using `setInterval`; format: `MM:SS`
5. Write `InCallChat.tsx` — 100ms peer messaging; right sidebar on desktop, bottom sheet on mobile
6. Write `AudioOnlyBanner.tsx` — displayed when bandwidth < 1 Mbps; "Audio-only mode" indicator
7. Write `useMediaBandwidth.ts` — subscribes to 100ms `HMSNotificationTypes.CHANGE_TRACK_STATE_REQUEST` + bandwidth stats; triggers audio-only mode after 5s below threshold
8. Write `VideoRoom.tsx` — orchestrates all video components within `HMSRoomProvider`
9. Write `FeedbackModal.tsx` — post-session modal: conditional fields per role (Riser vs Lifter form)
10. Write `sessions/[sessionId]/room/page.tsx` — dynamically imports `VideoRoom`; shows "Retry joining" on room creation error

**Exit criteria**: US3 acceptance scenarios 1–5 pass. Audio-only fallback triggers. Blank screen never shown on 100ms error.

---

### Phase E — Post-Session Feedback (US4)

**Backend:**

1. Write **failing** integration tests for:
   - `POST /api/sessions/:id/feedback` (Riser) — 201, correct fields
   - `POST /api/sessions/:id/feedback` (Lifter) — 201, correct fields
   - Duplicate submission — 409
   - Non-participant — 403
   - Session not COMPLETED — 422

2. Implement `feedback.service.ts`:
   - `submitFeedback(sessionId, authorUserId, data)`:
     - Determine `author_type` from session (riser_id vs lifter_id)
     - Check for existing feedback (UNIQUE constraint — 409 on duplicate)
     - INSERT session_feedback row
     - Create `session_completed` activity event if not already created

3. Implement `feedback.ts` route

**Exit criteria**: US4 acceptance scenarios 1–4 pass. Duplicate submission returns 409. `session_completed` activity event exists in DB.

---

### Phase F — Activity Feed (US5)

**Backend:**

1. Write **failing** integration tests for:
   - `GET /api/activity?limit=20` — reverse chronological, all 6 event types
   - `GET /api/activity/sidebar` — exactly 10 events
   - Empty state — 200 with empty array

2. Implement `activity.service.ts`:
   - `getFeedEvents(userId, limit, cursor)` → paginated `ActivityFeedResponse`
   - `getSidebarEvents(userId)` → last 10 events (no pagination)
   - Icon key mapping: `session_completed→video`, `badge_earned→badge`, `level_up→star`, `streak_milestone→flame`, `milestone_reached→flag`, `verification_approved→check-circle`, `session_reminder→bell`
   - Description template renderer: `renderEventDescription(event)` — uses `libs/constants`-keyed templates

3. Implement `activity.ts` route

**Frontend:**

1. Write `ActivityFeedItem.tsx` — icon, description, relative timestamp (`Intl.RelativeTimeFormat`), deep link
2. Write `ActivityFeedList.tsx` — virtualized list (React's native windowing via CSS `content-visibility`) + "Load more" button
3. Write `ActivityFeedSidebar.tsx` — replaces Sprint 3 stub; renders 10 most recent events
4. Write `activity/page.tsx` — server component loads first page; client-side pagination with React Query
5. Write `useNotificationPolling.ts` — React Query `useQuery` for `/api/notifications`, `refetchInterval: 30_000`; feeds unread count to sessions page header

**Exit criteria**: US5 acceptance scenarios 1–4 pass. Home sidebar stub replaced with live data. Empty state renders.

---

### Phase G — Lifter Verification (US6)

**Backend:**

1. Write **failing** unit tests for `computeVerificationScore()` (already in Phase A — verify still passing)
2. Write **failing** integration tests for:
   - `POST /api/verification/submit` — score computed, record created, auto-decision applied
   - `POST` when `status='pending'` already — 409
   - `POST` when `status='approved'` — 409
   - Non-Lifter submitting — 403
   - `GET /api/verification/status` — correct status + canResubmit flag

3. Implement `verification.service.ts`:
   - `submitVerification(userId)`:
     - Check: only Lifters/Dual users allowed
     - Check: no existing pending/approved application
     - Load profile data; call `computeVerificationScore(profileData)` from `libs/utils`
     - INSERT `lifter_verifications` row
     - Apply auto-decision: score ≥ 80 → 'approved', < 30 → 'rejected', else → 'pending'
     - UPDATE `profiles.verification_status` accordingly
     - If approved: create `verification_approved` activity event + notification
   - `getVerificationStatus(userId)` → current status + canResubmit flag

4. Implement `verification.ts` route

**Frontend:**

1. Write `VerificationStatusBadge.tsx` — green/approved, gold/pending, red/rejected, grey/not_submitted
2. Write `VerificationCTA.tsx` — "Submit for Verification" button (shown when canResubmit = true); pending/approved state display
3. Wire `VerificationCTA` into profile page (Lifter/Dual only) and settings page (Lifter/Dual only)

**Exit criteria**: US6 acceptance scenarios 1–5 pass. Auto-approve (score ≥ 80) and auto-reject (score < 30) verified in integration tests.

---

### Phase H — Admin Verification Queue (US7)

**Backend:**

1. Write `require-admin.ts` middleware:
   - Get user from Clerk session via auth adapter
   - Check `users.is_admin === true` → 403 if false
   - No PII in middleware logs

2. Write **failing** integration tests for:
   - `GET /api/admin/verification` — 200 with pending items, correct count
   - `POST /api/admin/verification/:id/decision` (approve) — profile updated, audit log written, notification sent
   - `POST /api/admin/verification/:id/decision` (reject) — profile updated, audit log written
   - `POST /api/admin/verification/:id/decision` (request_info) — status updated, notification sent
   - Non-admin access — 403

3. Implement `admin/verification.service.ts` (or extend `verification.service.ts`):
   - `getVerificationQueue()` → all pending applications with joined Lifter profile data
   - `processAdminDecision(verificationId, adminUserId, action, note)`:
     - UPDATE `lifter_verifications.status`, `reviewed_at`, `reviewed_by`
     - UPDATE `profiles.verification_status`
     - Write `audit_log` entry: `{ actor_user_id: adminUserId, action: verification_${action}, entity_type: 'lifter_verification', entity_id: verificationId, metadata: { note } }`
     - Send in-app notification to Lifter

4. Implement `admin/verification.ts` route (rate limit: 30 req/min per admin user)

**Frontend:**

1. Write `AdminScoreBreakdown.tsx` — visual breakdown table showing each scoring component
2. Write `AdminVerificationCard.tsx` — Lifter profile summary, score bar, 3 action buttons with confirmation dialog
3. Write `admin/verification/page.tsx` — server component loads queue; empty state for clean queue
4. Write `admin/verification/error.tsx`
5. Add `/admin/verification` to `nav.config.ts` with `roles: ['admin']` — conditionally rendered based on `user.is_admin`

**Exit criteria**: US7 acceptance scenarios 1–5 pass. Audit log entries verifiable in DB. Non-admin blocked with 403.

---

### Phase I — Polish & Cross-Cutting (Final)

1. **Lighthouse audits**: all 6 new pages (`/sessions`, `/sessions/request/[id]`, `/sessions/[id]`, `/sessions/[id]/room`, `/activity`, `/admin/verification`) — fix until ≥ 95
2. **Bundle analysis**: `/sessions/[id]/room` with dynamic import — verify `@100mslive/react-sdk` is code-split; other routes ≤ 500KB
3. **WCAG 2.1 AA**: calendar grid keyboard navigation, video control buttons (accessible labels), feedback star rating (keyboard + screen reader)
4. **Mobile viewport**: booking flow full-screen steps at 375px; in-call chat as bottom sheet on mobile; sessions list single-column
5. **Error boundaries**: smoke-test all `error.tsx` files
6. **Rate limit headers**: verify 429 + `Retry-After` on all rate-limited endpoints
7. **Coverage gate**: `npx vitest --coverage` — ≥ 80% backend, ≥ 70% frontend non-UI
8. **Empty states**: no-sessions, no-activity, no-admin-queue all render correctly
9. **Polling teardown**: `useSessionPolling` and `useNotificationPolling` stop polling when user navigates away (React Query unmount cleanup)
10. **Job log audit**: verify no PII appears in BullMQ job log output for reminder and expiry jobs

---

## Test Strategy

### Unit Tests (libs/utils)

| File | What to test |
|---|---|
| `libs/utils/src/__tests__/calendar-slots.test.ts` | Empty availability → []; Mon-Fri 9-5 → 8 slots/day × 10 weekdays; booked slot excluded; timezone conversion accuracy |
| `libs/utils/src/__tests__/verification-score.test.ts` | All 6 boundary conditions; all max (100); duplicate email (nodup=0); each signal independently |
| `libs/utils/src/__tests__/ics-generator.test.ts` | Output contains DTSTART, DTEND, UID, SUMMARY; DTEND = DTSTART + 60min |

### Unit Tests (backend jobs)

| File | What to test |
|---|---|
| `apps/backend/src/jobs/__tests__/session-reminder.test.ts` | Happy path (2 notifications created); idempotency (no-op on second run); cancelled session (exits cleanly) |
| `apps/backend/src/jobs/__tests__/session-expiry.test.ts` | PENDING → CANCELLED after expiry; non-PENDING session ignored (no-op) |

### Integration Tests (backend)

| Route group | Key scenarios |
|---|---|
| `GET /sessions/slots` | Available slots, empty availability, booked slot excluded, 401 |
| `POST /sessions` | 201 PENDING, 409 slot conflict, 400 topic length, 401 |
| `POST /sessions/:id/accept` | PENDING→SCHEDULED, 100ms room created, notifications sent, reminder jobs enqueued |
| `POST /sessions/:id/decline` | PENDING→CANCELLED, Riser notified |
| `GET /sessions/:id/join-token` | Valid token, 403 non-participant, 400 wrong status |
| `POST /sessions/:id/end` | COMPLETED, XP awarded, feedback form triggered |
| `POST /sessions/:id/feedback` | Riser + Lifter variants, 409 duplicate, 403 non-participant, 422 not COMPLETED |
| `GET /activity` | All event types, pagination, empty state |
| `POST /verification/submit` | Auto-approve, auto-reject, manual review, 409 existing pending |
| `GET /admin/verification` | Queue with items, 403 non-admin |
| `POST /admin/verification/:id/decision` | All 3 actions, audit log written, notification sent |

### Frontend Non-UI Tests (vitest)

- `computeAvailableSlots()` correctness (in libs/utils)
- `computeVerificationScore()` boundary conditions
- `useSessionPolling` — verify `refetchInterval: 30_000` configured
- Session status transition validation (client-side guard before API call)

---

## Definition of Done

- [ ] All 8 user stories have passing acceptance tests
- [ ] Calendar slot computation unit tests pass with ≥ 95% line coverage
- [ ] Verification score unit tests pass; all 5 signal boundary conditions tested
- [ ] All backend integration tests pass (happy path + error cases)
- [ ] Overall backend coverage ≥ 80%, frontend non-UI ≥ 70%
- [ ] Lighthouse ≥ 95 on all 6 new pages
- [ ] `@100mslive/react-sdk` code-split to video room route only; all other routes ≤ 500KB
- [ ] WCAG 2.1 AA: calendar grid, video controls, feedback star rating all keyboard + screen reader accessible
- [ ] 100ms room creation failure: "Retry joining" CTA shown — no blank screen
- [ ] Audio-only fallback activates at < 1 Mbps without user intervention
- [ ] Feedback duplication returns 409 — no double submissions in DB
- [ ] Session reminder jobs: idempotent (double-trigger creates 0 duplicate notifications)
- [ ] Dead-letter queue routing tested with max-retry exhaustion simulation
- [ ] No PII in BullMQ job logs (only `session_id` and `reminder_type`)
- [ ] Admin verification: audit log entry written for every decision
- [ ] Non-admin blocked with 403 on all `/api/admin/*` routes
- [ ] `nav.config.ts` updated — no direct nav component edits
- [ ] All state transitions run in `db.transaction()` — no partial writes
- [ ] Session state machine: invalid transitions return 422 (e.g., COMPLETED → SCHEDULED)
- [ ] Sprint 5 seed script: reproducible in < 15 seconds; smoke tests in quickstart.md all pass
- [ ] Migration `0005_sessions_video_verification` is reversible (down migration provided)
