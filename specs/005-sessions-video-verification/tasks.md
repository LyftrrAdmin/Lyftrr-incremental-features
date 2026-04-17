# Tasks: Session Booking Flow, Video Sessions, Activity Feed, and Lifter Verification

**Feature**: 005-sessions-video-verification | **Sprint**: 5  
**Input**: `specs/005-sessions-video-verification/` (spec.md, plan.md, data-model.md, contracts/, research.md, quickstart.md)  
**TDD**: All test tasks MUST be written first and confirmed FAILING before implementation begins (Constitution XIV)

## Format: `[ID] [P?] [Story] Description with file path`

- **[P]**: Parallelizable — touches different files, no dependency on in-progress tasks
- **[USN]**: Maps to User Story N from spec.md
- Setup and Foundational phases: no story label
- Tests MUST precede implementation within each story

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: DB schema, seed, nav config, and route registration — must complete before any user story begins.

- [ ] T001 Modify Drizzle schema `apps/backend/src/db/schema/sessions.ts` — add 6 new columns: `topic`, `message`, `started_at`, `ended_at`, `video_room_id`, `expires_at`
- [ ] T002 Modify Drizzle schema `apps/backend/src/db/schema/users.ts` — add `is_admin BOOLEAN NOT NULL DEFAULT false`
- [ ] T003 [P] Create Drizzle schema `apps/backend/src/db/schema/session-feedback.ts` — `session_feedback` table with UNIQUE(session_id, author_user_id)
- [ ] T004 [P] Create Drizzle schema `apps/backend/src/db/schema/lifter-verifications.ts` — `lifter_verifications` table with `score_breakdown` JSONB
- [ ] T005 [P] Create Drizzle schema `apps/backend/src/db/schema/in-app-notifications.ts` — `in_app_notifications` table with partial index on unread
- [ ] T006 Write and run migration `apps/backend/src/db/migrations/0005_sessions_video_verification.ts` — ALTER sessions, ALTER users, CREATE session_feedback, lifter_verifications, in_app_notifications; include down migration
- [ ] T007 Create Sprint 5 seed file `apps/backend/src/db/seeds/sprint-5-sessions-verification.ts` — 6 users (including admin-user with is_admin=true), 5 sessions across all statuses, 2 lifter_verifications, 12 activity events, 2 in_app_notifications per quickstart.md

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared utilities, constants, types, and notification helper — all user stories depend on these.

**⚠️ CRITICAL**: No user story work begins until this phase is complete.

- [ ] T008 [P] Write FAILING unit tests for `computeAvailableSlots()` in `libs/utils/src/__tests__/calendar-slots.test.ts` — cover: empty availability→[], Mon–Fri 9–5→8 slots/day×10 weekdays, booked slot excluded, timezone boundary
- [ ] T009 [P] Write FAILING unit tests for `computeVerificationScore()` in `libs/utils/src/__tests__/verification-score.test.ts` — cover all 6 components (0 each, max each), total=100, total=0, nodup fail, expertise<3
- [ ] T010 Implement `computeAvailableSlots(availability, bookedSessions, timezone, windowDays)` in `libs/utils/src/calendar-slots.ts` — make T008 tests green
- [ ] T011 Implement `computeVerificationScore(profile)` in `libs/utils/src/verification-score.ts` — make T009 tests green; return `{ score, breakdown: VerificationScoreBreakdown }`
- [ ] T012 [P] Implement `generateIcsContent(session, riserName, lifterName)` in `libs/utils/src/ics-generator.ts` — RFC 5545 template string; unit test: DTSTART, DTEND=DTSTART+60min, UID=`session-{id}@lyftrr.com`
- [ ] T013 [P] Write `libs/constants/src/session-reminders.ts` — `REMINDER_TYPES`, `REMINDER_OFFSETS` (24h=-86400000, 1h=-3600000, 15m=-900000)
- [ ] T014 [P] Write `libs/constants/src/verification-scoring.ts` — `SCORE_WEIGHTS`, `AUTO_APPROVE_THRESHOLD=80`, `AUTO_REJECT_THRESHOLD=30`
- [ ] T015 Write Zod schema files in `libs/types/src/`: `sessions.ts`, `feedback.ts`, `notifications.ts`, `activity.ts`, `verification.ts` — derived from contracts/; re-export all from `libs/types/src/index.ts`
- [ ] T016 Implement `writeNotification(userId, type, payload)` helper in `apps/backend/src/services/notification.service.ts` — synchronous DB insert into `in_app_notifications`; payload must not contain PII

**Checkpoint**: All utility tests green. Migration applied. Notification helper works. Proceed to user stories.

---

## Phase 3: User Story 1 — Riser Submits a Session Request (Priority: P1) 🎯 MVP

**Goal**: Riser completes 6-step booking flow; session created in PENDING state; Lifter notified.

**Independent Test**: Seed lifter-carol with availability Mon–Fri 9–5. Sign in as riser-alex, GET /api/sessions/slots, POST /api/sessions with a valid slot. Verify DB session row: `status='PENDING'`, `topic`, `message`, `expires_at=created_at+48h`. Verify lifter-carol has an unread `session_request` notification.

### Tests — US1 (write first, confirm FAILING)

- [ ] T017 [P] [US1] Write FAILING integration tests for `GET /api/sessions/slots` in `apps/backend/src/routes/__tests__/sessions.test.ts` — cases: valid lifter with availability, no availability→empty array, booked slot excluded, 401 unauthenticated, invalid timezone
- [ ] T018 [P] [US1] Write FAILING integration tests for `POST /api/sessions` and `GET /api/sessions` in `apps/backend/src/routes/__tests__/sessions.test.ts` — cases: 201 PENDING, 409 slot conflict, 400 topic>200 chars, 401 unauthenticated, Lifter attempting to book→403

### Implementation — US1

- [ ] T019 [US1] Implement `getAvailableSlots(lifterId, viewerTimezone, windowDays)` and `createSession(riserId, lifterId, topic, scheduledAt, message?)` in `apps/backend/src/services/session.service.ts` — slot re-validation before insert; sets `expires_at = now + 48h`; calls `writeNotification()` for Lifter
- [ ] T020 [US1] Implement `apps/backend/src/routes/sessions.ts` — `GET /api/sessions/slots` (60 req/min), `POST /api/sessions` (20 req/min), `GET /api/sessions` (paginated, status filter); Zod validation on all inputs
- [ ] T021 [P] [US1] Write `BookingStep1Topic.tsx` in `apps/frontend/src/components/sessions/BookingStep1Topic.tsx` — free-text input max 200 chars with counter, expertise tag chips (from Lifter profile), chip click populates input
- [ ] T022 [P] [US1] Write `TimezoneSelector.tsx` in `apps/frontend/src/components/sessions/TimezoneSelector.tsx` — `<select>` from `Intl.supportedValuesOf('timeZone')`; defaults to `Intl.DateTimeFormat().resolvedOptions().timeZone`
- [ ] T023 [P] [US1] Write `CalendarGrid.tsx` in `apps/frontend/src/components/sessions/CalendarGrid.tsx` — renders 14-day slot grid; greyed-out + unselectable for `available=false` slots; selected slot highlighted with `accent-cyan` token
- [ ] T024 [US1] Write `BookingStep2Calendar.tsx` in `apps/frontend/src/components/sessions/BookingStep2Calendar.tsx` — composes CalendarGrid + TimezoneSelector; fetches slots via React Query on mount and on timezone change
- [ ] T025 [P] [US1] Write `BookingStep3Message.tsx` in `apps/frontend/src/components/sessions/BookingStep3Message.tsx` — optional textarea max 500 chars; prompt copy; character counter; skip button
- [ ] T026 [P] [US1] Write `BookingStep4Confirm.tsx` in `apps/frontend/src/components/sessions/BookingStep4Confirm.tsx` — summary card (Lifter avatar, name, topic, date/time in local TZ, message preview or "No message"); "Submit Request" CTA calls POST /api/sessions
- [ ] T027 [P] [US1] Write `BookingSuccess.tsx` in `apps/frontend/src/components/sessions/BookingSuccess.tsx` — post-submission state: "Request sent to [first name]", 48h window note, link to /sessions
- [ ] T028 [US1] Write `BookingFlow.tsx` in `apps/frontend/src/components/sessions/BookingFlow.tsx` — stepper shell: manages step state (1–5) in local state; progress bar (step X of 4); Back button on every step; slides between steps
- [ ] T029 [US1] Write `apps/frontend/src/app/(app)/sessions/request/[lifterId]/page.tsx` — server component loads Lifter profile; renders `<BookingFlow>`; write `error.tsx` alongside

**Checkpoint**: US1 acceptance scenarios 1–9 pass. PENDING session in DB. Lifter notification created.

---

## Phase 4: User Story 2 — Lifter Accepts or Declines a Session Request (Priority: P2)

**Goal**: Lifter sees PENDING requests on /sessions page; accepts→SCHEDULED (100ms room created, reminder jobs enqueued); declines→CANCELLED (Riser notified). Expiry job auto-cancels after 48h.

**Independent Test**: Seed session-pending-1. Sign in as lifter-carol, GET /api/sessions?status=PENDING. Accept. Verify DB: status=SCHEDULED, video_room_id not null. Verify BullMQ has 3 reminder job IDs for the session. Verify both users have `session_accepted` notification.

### Tests — US2 (write first, confirm FAILING)

- [ ] T030 [P] [US2] Write FAILING integration tests for `POST /api/sessions/:id/accept` in `apps/backend/src/routes/__tests__/sessions.test.ts` — cases: PENDING→SCHEDULED, 100ms room ID stored, reminder jobs enqueued, both notified, non-Lifter→403, wrong status→422
- [ ] T031 [P] [US2] Write FAILING integration tests for `POST /api/sessions/:id/decline`, `GET /api/sessions/:id`, and `GET /api/sessions/:id/calendar` in `apps/backend/src/routes/__tests__/sessions.test.ts` — decline: PENDING→CANCELLED, Riser notified, slot released; detail: full session object, calendarDownloadUrl present when SCHEDULED; calendar: 200 with `Content-Type: text/calendar`, ICS body contains DTSTART/DTEND/UID=`session-{id}@lyftrr.com`, 404 on non-SCHEDULED session

### Implementation — US2

- [ ] T032 [US2] Implement `createVideoRoom(sessionId)` in `apps/backend/src/services/video.service.ts` — calls 100ms Management REST API `POST https://api.100ms.live/v2/rooms`; retries up to 3 times with exponential backoff; on all failures: logs alert (no PII), returns null (session stays SCHEDULED with video_room_id=null)
- [ ] T033 [US2] Implement `transitionSession(sessionId, toStatus, actorId)` in `apps/backend/src/services/session.service.ts` — validates legal transition; runs in `db.transaction()`; on SCHEDULED: calls `createVideoRoom()`, enqueues 3 reminder BullMQ jobs via jobId=`session-reminder:${sessionId}:${type}` with delays from REMINDER_OFFSETS, enqueues expiry job; on CANCELLED: removes pending reminder + expiry jobs from queue
- [ ] T034 [US2] Add `POST /api/sessions/:id/accept`, `POST /api/sessions/:id/decline`, and `GET /api/sessions/:id/calendar` endpoints to `apps/backend/src/routes/sessions.ts` — calendar endpoint returns ICS via `generateIcsContent()` with `Content-Type: text/calendar`
- [ ] T035 [P] [US2] Write `SessionStatusBadge.tsx` in `apps/frontend/src/components/sessions/SessionStatusBadge.tsx` — status→colour token map: PENDING=`accent-gold`, SCHEDULED=`accent-cyan`, IN_PROGRESS=`accent-cyan`, COMPLETED=`accent-green`, CANCELLED=`accent-red`
- [ ] T036 [P] [US2] Write `SessionCard.tsx` in `apps/frontend/src/components/sessions/SessionCard.tsx` — avatar pair (riser + lifter), topic, date/time (local TZ via `Intl`), status badge, role-aware CTAs (Accept/Decline for Lifter on PENDING; "Join" for both on SCHEDULED within 10-min window; "Leave feedback" for COMPLETED without feedback)
- [ ] T037 [US2] Write `apps/frontend/src/app/(app)/sessions/page.tsx` — role-aware unified list; groups by status (upcoming vs past); polling via `useSessionPolling`; write `error.tsx`
- [ ] T038 [US2] Write `apps/frontend/src/app/(app)/sessions/[sessionId]/page.tsx` — session detail; "Join session" CTA (visible when `canJoin=true`); `.ics` download link; write `error.tsx`
- [ ] T039 [US2] Write `useSessionPolling.ts` in `apps/frontend/src/hooks/useSessionPolling.ts` — React Query `useQuery` for `/api/sessions` with `refetchInterval: 30_000`; returns sessions list and invalidation helper

**Checkpoint**: US2 acceptance scenarios 1–4 pass. SCHEDULED session has `video_room_id`. Reminder jobs visible in BullMQ queue.

---

## Phase 5: User Story 3 — Riser and Lifter Complete a Live Video Session (Priority: P3)

**Goal**: Both parties join via 100ms SDK; session transitions IN_PROGRESS→COMPLETED on end-call; audio-only fallback at <1Mbps; XP awarded; feedback form shown.

**Independent Test**: Use session-scheduled-soon (within 10 min window). GET /api/sessions/:id/join-token as both users. Verify `{ roomId, authToken, role }` returned. In-browser: join room, verify both video tiles. End call → status=COMPLETED in DB, `ended_at` set, XP incremented for Riser.

### Tests — US3 (write first, confirm FAILING)

- [ ] T040 [P] [US3] Write FAILING integration tests for `GET /api/sessions/:id/join-token` in `apps/backend/src/routes/__tests__/sessions.test.ts` — cases: SCHEDULED session→200 with token, not a participant→403, session not SCHEDULED/IN_PROGRESS→400, 100ms API failure→503 with retry CTA hint
- [ ] T041 [P] [US3] Write FAILING integration tests for `POST /api/sessions/:id/end` in `apps/backend/src/routes/__tests__/sessions.test.ts` — cases: IN_PROGRESS→COMPLETED, `ended_at` set, XP awarded to Riser, Lifter `lives_impacted` incremented, `session_completed` activity events created, not a participant→403

### Implementation — US3

- [ ] T042 [US3] Implement `generateParticipantToken(sessionId, userId)` in `apps/backend/src/services/video.service.ts` — determines role (host=Lifter, guest=Riser); calls 100ms auth-token API; on first join transitions session SCHEDULED→IN_PROGRESS (records `started_at`); add `GET /api/sessions/:id/join-token` endpoint to `apps/backend/src/routes/sessions.ts`
- [ ] T043 [US3] Implement `POST /api/sessions/:id/end` endpoint in `apps/backend/src/routes/sessions.ts` — calls `transitionSession` IN_PROGRESS→COMPLETED; records `ended_at`; awards `SESSION_COMPLETE_XP` (from `libs/constants/xp-levels.ts`) to Riser via existing gamification util from Sprint 2/3; increments `profiles.lives_impacted` for Lifter; creates `session_completed` activity events for both users
- [ ] T044 [P] [US3] Install `@100mslive/react-sdk` as frontend dependency and write `VideoTile.tsx` in `apps/frontend/src/components/video/VideoTile.tsx` — renders single participant video track using `useVideo` + `useHMSStore` hooks; shows avatar fallback when video disabled
- [ ] T045 [P] [US3] Write `VideoControls.tsx` in `apps/frontend/src/components/video/VideoControls.tsx` — mute toggle (`useHMSActions.setLocalAudioEnabled`), camera-off toggle (`setLocalVideoEnabled`), end-call button (calls POST /sessions/:id/end then navigates to /sessions); accessible labels (WCAG)
- [ ] T046 [P] [US3] Write `SessionTimer.tsx` in `apps/frontend/src/components/video/SessionTimer.tsx` — counts up from 0 using `setInterval`; format `MM:SS`; stops on unmount
- [ ] T047 [P] [US3] Write `InCallChat.tsx` in `apps/frontend/src/components/video/InCallChat.tsx` — 100ms peer messaging via `useHMSActions.sendBroadcastMessage`; message list via `useHMSStore`; desktop: right sidebar (300px); mobile: bottom sheet toggle
- [ ] T048 [P] [US3] Write `AudioOnlyBanner.tsx` in `apps/frontend/src/components/video/AudioOnlyBanner.tsx` — shown when audio-only mode active; displays "Audio-only mode — limited bandwidth"
- [ ] T049 [US3] Write `useMediaBandwidth.ts` in `apps/frontend/src/hooks/useMediaBandwidth.ts` — subscribes to 100ms `HMSNotificationTypes` bandwidth stats; triggers audio-only mode after 5s sustained <1Mbps by disabling remote video tracks
- [ ] T050 [US3] Write `VideoRoom.tsx` in `apps/frontend/src/components/video/VideoRoom.tsx` — wraps `HMSRoomProvider`; composes VideoTile (×2), VideoControls, SessionTimer, InCallChat, AudioOnlyBanner; handles room creation error with "Retry joining" CTA (no blank screen)
- [ ] T051 [US3] Write `apps/frontend/src/app/(app)/sessions/[sessionId]/room/page.tsx` — `dynamic(() => import('@/components/video/VideoRoom'), { ssr: false })`; checks `canJoin` before rendering; error boundary for 100ms failures; write `error.tsx`

**Checkpoint**: US3 acceptance scenarios 1–5 pass. Both video tiles visible. Audio-only fallback triggers. End-call→COMPLETED in DB. No blank screens on 100ms failure.

---

## Phase 6: User Story 4 — Users Submit Post-Session Feedback (Priority: P4)

**Goal**: Both parties see feedback form after session ends; feedback stored with correct author_type; duplicates rejected; `session_completed` activity events created.

**Independent Test**: Use session-completed-1. POST /api/sessions/:id/feedback as riser-alex with starRating=4, wouldRequestAgain=true. Verify `session_feedback` row in DB: `author_type='riser'`. POST again → expect 409.

### Tests — US4 (write first, confirm FAILING)

- [ ] T052 [P] [US4] Write FAILING integration tests for `POST /api/sessions/:id/feedback` in `apps/backend/src/routes/__tests__/feedback.test.ts` — cases: Riser submission (201, author_type=riser, wouldRequestAgain), Lifter submission (201, author_type=lifter, riserPrepared), duplicate→409, non-participant→403, session not COMPLETED→422, missing required field→400

### Implementation — US4

- [ ] T053 [US4] Implement `submitFeedback(sessionId, authorUserId, data)` in `apps/backend/src/services/feedback.service.ts` — determines author_type from session; checks UNIQUE constraint (409 on duplicate); INSERTs `session_feedback` row; creates `session_completed` activity event via `activity.service` if not already created
- [ ] T054 [US4] Implement `apps/backend/src/routes/feedback.ts` — `POST /api/sessions/:id/feedback` (10 req/min per user); Zod validation for both SubmitRiserFeedbackRequest and SubmitLifterFeedbackRequest
- [ ] T055 [US4] Write `FeedbackModal.tsx` in `apps/frontend/src/components/sessions/FeedbackModal.tsx` — renders conditional fields based on user's role in session (Riser: starRating, freeText, wouldRequestAgain; Lifter: starRating, riserPrepared, freeText); shown immediately on session COMPLETED; re-accessible from SessionCard "Leave feedback" CTA

**Checkpoint**: US4 acceptance scenarios 1–4 pass. `session_feedback` row in DB. Duplicate rejected with 409.

---

## Phase 7: User Story 5 — User Views the Activity Feed (Priority: P5)

**Goal**: `/activity` shows full history reverse-chronologically; Home sidebar stub replaced with live data (last 10 events); empty state renders.

**Independent Test**: Sign in as riser-alex (seeded with 12 events). GET /api/activity?limit=20. Verify 12 events, reverse chronological. GET /api/activity/sidebar — verify exactly 10. Sign in as admin-user (no events) → empty array.

### Tests — US5 (write first, confirm FAILING)

- [ ] T056 [P] [US5] Write FAILING integration tests for `GET /api/activity` and `GET /api/activity/sidebar` in `apps/backend/src/routes/__tests__/activity.test.ts` — cases: 20 events paginated, reverse chronological, hasMore=true when >limit, sidebar=exactly 10, empty state (user with no events), 401

### Implementation — US5

- [ ] T057 [US5] Implement `getFeedEvents(userId, limit, cursor)` and `getSidebarEvents(userId)` in `apps/backend/src/services/activity.service.ts` — cursor-based pagination on `created_at`; `renderEventDescription(event)` pure function mapping event_type → display string; `iconKey` map for all 7 event types
- [ ] T058 [US5] Implement `apps/backend/src/routes/activity.ts` — `GET /api/activity` (paginated) and `GET /api/activity/sidebar` (last 10, no pagination); 100 req/min rate limit
- [ ] T059 [P] [US5] Write `ActivityFeedItem.tsx` in `apps/frontend/src/components/activity/ActivityFeedItem.tsx` — icon (mapped from `iconKey`), description, relative timestamp via `Intl.RelativeTimeFormat`, deep link anchor
- [ ] T060 [P] [US5] Write `ActivityFeedList.tsx` in `apps/frontend/src/components/activity/ActivityFeedList.tsx` — renders list of `ActivityFeedItem`; "Load more" button (cursor-based); empty state: "No activity yet — complete a session to get started."
- [ ] T061 [US5] Write `ActivityFeedSidebar.tsx` in `apps/frontend/src/components/activity/ActivityFeedSidebar.tsx` — replaces Sprint 3 stub; fetches via `GET /api/activity/sidebar`; renders last 10 items; "View all" link to /activity
- [ ] T062 [US5] Write `apps/frontend/src/app/(app)/activity/page.tsx` — server component loads first page; client-side pagination via React Query; write `error.tsx`
- [ ] T063 [US5] Write `useNotificationPolling.ts` in `apps/frontend/src/hooks/useNotificationPolling.ts` — React Query `useQuery` for `/api/notifications?limit=20` with `refetchInterval: 30_000`; returns `notifications` list for display on /sessions page; no unread count badge (out of scope per Sprint 5 clarification Q3)

**Checkpoint**: US5 acceptance scenarios 1–4 pass. Sprint 3 activity stub replaced with live data. Empty state renders.

---

## Phase 8: User Story 6 — Lifter Submits for Verification (Priority: P6)

**Goal**: Lifter clicks "Submit for Verification"; score computed; auto-approve/reject applied immediately; manual review queue created for 30–79 scores.

**Independent Test**: Seed lifter-grace with no LinkedIn, no bio, 6yr exp, 2 expertise areas. POST /api/verification/submit. Expect score=25 (nodup=15+experience=10), autoDecision='rejected', profiles.verification_status='rejected'. Then update profile to max values → expect score=100, auto-approved.

### Tests — US6 (write first, confirm FAILING)

- [ ] T064 [P] [US6] Write FAILING integration tests for `POST /api/verification/submit` and `GET /api/verification/status` in `apps/backend/src/routes/__tests__/verification.test.ts` — cases: auto-reject (<30), auto-approve (≥80), manual review (30–79), 409 existing pending/approved, non-Lifter→403, canResubmit flag correct

### Implementation — US6

- [ ] T065 [US6] Implement `submitVerification(userId)` and `getVerificationStatus(userId)` in `apps/backend/src/services/verification.service.ts` — checks active application guard; calls `computeVerificationScore()` from `libs/utils`; INSERTs `lifter_verifications` row; applies auto-decision (UPDATE profiles.verification_status); creates `verification_approved` activity event + notification if auto-approved
- [ ] T066 [US6] Implement `apps/backend/src/routes/verification.ts` — `POST /api/verification/submit` + `GET /api/verification/status`; Lifter/Dual only (403 for Risers); 10 req/min rate limit
- [ ] T067 [P] [US6] Write `VerificationStatusBadge.tsx` in `apps/frontend/src/components/verification/VerificationStatusBadge.tsx` — status→icon+colour: approved=green check, pending=gold clock, rejected=red x, not_submitted=grey dash
- [ ] T068 [US6] Write `VerificationCTA.tsx` in `apps/frontend/src/components/verification/VerificationCTA.tsx` — "Submit for Verification" button (when canResubmit=true); pending/approved state copy; wire into `apps/frontend/src/app/(app)/profile/page.tsx` (Lifter/Dual section) and `apps/frontend/src/app/(app)/settings/page.tsx` (Expertise section)

**Checkpoint**: US6 acceptance scenarios 1–5 pass. Auto-approve (≥80) and auto-reject (<30) verified. canResubmit logic correct.

---

## Phase 9: User Story 7 — Admin Reviews Verification Queue (Priority: P7)

**Goal**: Admin at `/admin/verification` sees pending applications; Approve/Reject/Request More Info each writes an audit_log entry; Lifter notified; non-admins blocked with 403.

**Independent Test**: Seed 3 pending lifter_verifications. Sign in as admin-user. GET /api/admin/verification → 3 items. POST /api/admin/verification/:id/decision {action:'approve'}. Verify profiles.verification_status='approved', audit_log entry exists with action='verification_approved', Lifter has in_app_notification.

### Tests — US7 (write first, confirm FAILING)

- [ ] T069 [P] [US7] Write FAILING integration tests for `GET /api/admin/verification` in `apps/backend/src/routes/__tests__/admin-verification.test.ts` — cases: 200 with queue items, correct pending count, non-admin→403
- [ ] T070 [P] [US7] Write FAILING integration tests for `POST /api/admin/verification/:id/decision` in `apps/backend/src/routes/__tests__/admin-verification.test.ts` — cases: approve (profile updated, audit_log written, notification sent), reject, request_info, non-admin→403, already-reviewed→409

### Implementation — US7

- [ ] T071 [US7] Write `require-admin.ts` middleware in `apps/backend/src/middleware/require-admin.ts` — gets user via auth adapter; checks `users.is_admin === true`; returns 403 JSON if false; no PII in logs
- [ ] T072 [US7] Implement `getVerificationQueue()` and `processAdminDecision(verificationId, adminUserId, action, note)` in `apps/backend/src/services/verification.service.ts` — queue: join lifter_verifications + profiles + users for admin view; decision: UPDATE verification + profile; writes `audit_log` (action=verification_approved|rejected|info_requested, entity_type='lifter_verification', metadata={note}); sends in_app_notification to Lifter
- [ ] T073 [US7] Implement `apps/backend/src/routes/admin/verification.ts` — `GET /api/admin/verification` + `POST /api/admin/verification/:id/decision`; protected by `requireAdmin` middleware; 30 req/min per admin
- [ ] T074 [P] [US7] Write `AdminScoreBreakdown.tsx` in `apps/frontend/src/components/admin/AdminScoreBreakdown.tsx` — table showing each of 5 scoring components with actual score vs max; total bar
- [ ] T075 [US7] Write `AdminVerificationCard.tsx` in `apps/frontend/src/components/admin/AdminVerificationCard.tsx` — Lifter profile summary (name, bio excerpt, LinkedIn, expertise, experience), score bar using AdminScoreBreakdown, 3 action buttons (Approve/Reject/Request More Info) each with confirmation dialog before submit
- [ ] T076 [US7] Write `apps/frontend/src/app/(app)/admin/verification/page.tsx` — server component loads queue; renders AdminVerificationCard list; empty state "Verification queue is clear"; protected by `is_admin` check on server; write `error.tsx`

**Checkpoint**: US7 acceptance scenarios 1–5 pass. Audit log entries in DB for every decision. Non-admin blocked with 403.

---

## Phase 10: User Story 8 — Session Reminders Fire Automatically (Priority: P8)

**Goal**: BullMQ `session-reminder` job creates in_app_notifications for both participants at T-24h, T-1h, T-15m; idempotent (double fire = no-op); dead-lettered on max retries; expiry job auto-cancels PENDING sessions at 48h.

**Independent Test**: Seed SCHEDULED session 2h in future. Directly invoke reminder job handler with `{sessionId, reminderType:'1h'}`. Verify 2 new `in_app_notifications` rows (type=session_reminder). Invoke again → still 2 rows (idempotency). Invoke with a CANCELLED session → 0 new notifications.

### Tests — US8 (write first, confirm FAILING)

- [ ] T077 [P] [US8] Write FAILING unit tests for `session-reminder.ts` job handler in `apps/backend/src/jobs/__tests__/session-reminder.test.ts` — cases: happy path (2 notifications created for riser+lifter), idempotency (second call→no new notifications), cancelled session→job exits with no-op, no PII in log output
- [ ] T078 [P] [US8] Write FAILING unit tests for `session-expiry.ts` job handler in `apps/backend/src/jobs/__tests__/session-expiry.test.ts` — cases: PENDING session past expires_at→CANCELLED + Riser notified, non-PENDING session→no-op, reminder jobs removed on cancellation

### Implementation — US8

- [ ] T079 [US8] Implement `session-reminder.ts` BullMQ job handler in `apps/backend/src/jobs/session-reminder.ts` — reads current session status before acting; if not SCHEDULED/IN_PROGRESS: exit no-op; calls `writeNotification()` for both riser_id and lifter_id with type=session_reminder; jobId=`session-reminder:${sessionId}:${reminderType}` (idempotency); max 3 retries, exponential backoff; dead-letter queue on exhaustion + monitoring alert; logs only `session_id` and `reminder_type` (no PII); job payload includes `version: 1`
- [ ] T080 [US8] Implement `session-expiry.ts` BullMQ job handler in `apps/backend/src/jobs/session-expiry.ts` — checks current session status; if not PENDING: exit no-op; calls `transitionSession(sessionId, 'CANCELLED', 'system')` which removes reminder jobs and notifies Riser; jobId=`session-expiry:${sessionId}`; same retry/dead-letter pattern as reminder job
- [ ] T081 [US8] Register `session-reminder` and `session-expiry` queue workers in `apps/backend/src/jobs/index.ts` — wire into Bull board for observability; confirm both queues appear in BullMQ dashboard in dev

**Checkpoint**: US8 acceptance scenarios 1–5 pass. Idempotency verified. Dead-letter routing confirmed. No PII in job logs.

---

## Phase 11: Polish & Cross-Cutting Concerns

**Purpose**: Lighthouse targets, bundle budget, WCAG, coverage gates, empty states, mobile viewport.

- [ ] T082 [P] Run Lighthouse audits on all 6 new pages (`/sessions`, `/sessions/request/[id]`, `/sessions/[id]`, `/sessions/[id]/room`, `/activity`, `/admin/verification`) — fix issues until all pages score ≥95 on Performance, Accessibility, Best Practices
- [ ] T083 [P] Run `@next/bundle-analyzer` (devDependency) — verify `@100mslive/react-sdk` code-split to room route only; verify all other new routes ≤500KB initial JS; fix any regressions
- [ ] T084 [P] WCAG 2.1 AA audit — calendar grid keyboard navigation (arrow keys to select slots), video control buttons (aria-labels), feedback star rating (keyboard + screen reader), booking flow step progression; fix all axe-core violations
- [ ] T085 [P] Mobile viewport verification — booking flow full-screen steps at 375px; in-call chat as bottom sheet on mobile; sessions list single-column; admin queue stacked cards; fix any layout overflows
- [ ] T086 [P] Verify all 6 `error.tsx` boundaries render gracefully — temporarily throw in each page server component, confirm error UI shown (no blank screen, no unhandled exception)
- [ ] T087 Rate limit verification — curl all rate-limited endpoints past their limits; verify 429 + `Retry-After` header returned for all new routes
- [ ] T088 Run coverage gate — `npx vitest --coverage` from repo root; verify ≥80% line coverage on backend business logic (session service, verification service, feedback service, job handlers); ≥70% on frontend non-UI logic (hooks, booking flow state); fix any gaps
- [ ] T089 Verify quickstart.md smoke tests — run all 8 bash smoke tests from `specs/005-sessions-video-verification/quickstart.md` against a fresh seeded dev environment; fix any failures

---

## Post-Analyze Additions (from /speckit-analyze 2026-04-17)

### Remediation: C1 — Missing Notifications Backend Route

- [ ] T090 [P] Write FAILING integration tests for `GET /api/notifications` and `PATCH /api/notifications/read` in `apps/backend/src/routes/__tests__/notifications.test.ts` — cases: 200 with list (unread first), `read_at` updated on PATCH, 401 unauthenticated, empty list for new user
- [ ] T091 Implement `apps/backend/src/routes/notifications.ts` — `GET /api/notifications?limit=20` (sorted unread-first then by created_at desc); `PATCH /api/notifications/read` (mark array of IDs as read, sets `read_at = now`); 100 req/min; Zod validation; payload must not expose PII

### Remediation: C2 — Home Page Sidebar Not Wired (FR-026)

- [ ] T092 Update `apps/frontend/src/app/(app)/home/page.tsx` — replace Sprint 3 activity feed stub with `<ActivityFeedSidebar />` component (from T061); verify sidebar shows last 10 events via `/api/activity/sidebar`

### Remediation: C3 — Nav Config Not Updated (Constitution V)

- [ ] T093 Update `apps/frontend/src/config/nav.config.ts` — add Sessions nav item (`href: '/sessions'`, `roles: ['riser', 'lifter', 'both']`, appropriate icon) and Activity nav item (`href: '/activity'`, `roles: ['riser', 'lifter', 'both']`); admin verification route is server-protected and intentionally not in nav

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — start immediately
- **Phase 2 (Foundational)**: Depends on Phase 1 (migration must be applied before services can write to new tables)
- **Phases 3–10 (User Stories)**: All depend on Phase 2 completion
  - US1 (Phase 3): No inter-story dependencies — start after Phase 2
  - US2 (Phase 4): Depends on US1 Phase 3 complete (accept/decline requires sessions to exist)
  - US3 (Phase 5): Depends on US2 Phase 4 complete (video join requires SCHEDULED session)
  - US4 (Phase 6): Depends on US3 Phase 5 complete (feedback requires COMPLETED session)
  - US5 (Phase 7): Depends on Phase 2 only — activity feed can be built independently of US1–4
  - US6 (Phase 8): Depends on Phase 2 only — verification can be built independently
  - US7 (Phase 9): Depends on US6 Phase 8 complete (admin queue requires verification submissions)
  - US8 (Phase 10): Depends on US2 Phase 4 complete (reminder jobs triggered by SCHEDULED transition)
- **Phase 11 (Polish)**: Depends on all desired user stories complete

### Parallel Opportunities Within Each Phase

**Phase 2 (Foundational)**:
- T008 + T009: Write calendar-slots and verification-score tests in parallel
- T013 + T014: Write constants files in parallel

**Phase 3 (US1)**:
- T017 + T018: Write both sets of integration tests in parallel
- T021 + T022 + T023: BookingStep1Topic, TimezoneSelector, CalendarGrid — all different files
- T025 + T026 + T027: BookingStep3, Step4, BookingSuccess — all different files

**Phase 4 (US2)**:
- T030 + T031: Both sets of integration tests in parallel
- T035 + T036: SessionStatusBadge and SessionCard in parallel

**Phase 5 (US3)**:
- T040 + T041: Both integration test sets in parallel
- T044 + T045 + T046 + T047 + T048: All video sub-components (different files)

**Phase 9 (US7)**:
- T069 + T070: Both test sets in parallel
- T074: AdminScoreBreakdown can be written while T071–T073 are in progress

**Phase 11 (Polish)**:
- T082 + T083 + T084 + T085: Lighthouse, bundle, WCAG, mobile — fully independent

---

## Parallel Execution Example: Phase 3 (US1)

```bash
# Step 1: Write tests first (both in parallel — different test files)
Task: "T017 — FAILING integration tests for GET /api/sessions/slots"
Task: "T018 — FAILING integration tests for POST /api/sessions"

# Step 2: Implement backend (sequential — T019 needed by T020)
Task: "T019 — session.service.ts (getAvailableSlots + createSession)"
# then:
Task: "T020 — sessions.ts route (slots + create + list)"

# Step 3: All frontend step components in parallel (different files)
Task: "T021 — BookingStep1Topic.tsx"
Task: "T022 — TimezoneSelector.tsx"
Task: "T023 — CalendarGrid.tsx"
Task: "T025 — BookingStep3Message.tsx"
Task: "T026 — BookingStep4Confirm.tsx"
Task: "T027 — BookingSuccess.tsx"

# Step 4: Sequential assembly
Task: "T024 — BookingStep2Calendar.tsx (depends on T022 + T023)"
Task: "T028 — BookingFlow.tsx (depends on all steps)"
Task: "T029 — page.tsx (depends on T028)"
```

---

## Implementation Strategy

### MVP First (US1 + US2 Only — Phases 1–4)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL — blocks all stories)
3. Complete Phase 3: US1 — Riser submits session request
4. **VALIDATE**: Session created in PENDING state, Lifter notified
5. Complete Phase 4: US2 — Lifter accepts/declines
6. **VALIDATE**: Full booking loop works end-to-end (PENDING → SCHEDULED → CANCELLED)
7. Deploy/demo if ready — the core session lifecycle is functional

### Incremental Delivery

1. Setup + Foundational → infrastructure ready
2. US1 → Risers can request sessions (MVP!)
3. US2 → Lifters can respond; reminders enqueued (MVP complete!)
4. US3 → Live video (core product value)
5. US4 → Post-session feedback (quality data)
6. US5 → Activity feed (engagement)
7. US6 → Lifter verification (trust)
8. US7 → Admin queue (trust management)
9. US8 → Reminder job handlers (operational reliability)
10. Polish → Production-ready

---

## Notes

- TDD is **non-negotiable** (Constitution XIV) — every failing test task precedes its implementation task
- `[P]` tasks touch different files — they can be launched as parallel agents
- Session state transitions run in `db.transaction()` — no partial writes
- `@100mslive/react-sdk` is code-split (dynamic import in T051) — does not affect other route budgets
- BullMQ job `jobId` format: `session-reminder:${sessionId}:${type}` — prevents duplicate enqueue and enables cancellation by ID
- Admin route `/api/admin/*` always passes through `requireAdmin` middleware (T071) before any business logic
- Stop after each phase checkpoint to validate the story independently before proceeding
