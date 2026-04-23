# Feature Specification: Session Booking Flow, Video Sessions, Activity Feed, and Lifter Verification

**Feature Branch**: `spec-kit/v2`
**Created**: 2026-04-17
**Status**: Draft
**Sprint**: 5

## Overview

Sprint 5 brings the core transactional loop of LYFTRR to life: Risers can request sessions with Lifters through a guided 6-step booking flow, both parties meet in a live video session, and a post-session feedback cycle closes the quality loop. A full activity feed surfaces engagement milestones across the platform. The Lifter verification system enables a trust infrastructure so Risers can identify credentialed mentors. Automated BullMQ reminder jobs ensure participants show up prepared.

---

## Clarifications

### Session 2026-04-23 (v2 reconciliation — Track F)

- Q: Are sessions (booking, video, feedback, verification, activity feed, admin queue, reminders) PI 1 or PI 2 scope? → A: PI 1 confirmed. All 8 spec 005 stories were absent from the v2 CSV due to an oversight. Added to v2 CSV on 2026-04-23 as rows 38–45. Spec 005 requires no changes — it is already complete.

### Session 2026-04-17

- Q: Where does a Lifter view and act on incoming PENDING session requests? → A: On the unified `/sessions` page — the same page Risers use, with role-aware content showing Accept/Decline CTAs for Lifters and PENDING status for Risers.
- Q: How does the frontend receive real-time session event updates (e.g. accept/decline, status changes)? → A: Client-side polling every 30 seconds against `/api/notifications` and `/api/sessions`. No SSE or WebSocket in Sprint 5.
- Q: Is a notification bell with unread count in the nav bar in scope for Sprint 5? → A: No. Notifications surface only through the activity feed at `/activity` and the `/sessions` page. No nav bell or unread count badge in Sprint 5.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Riser Submits a Session Request (Priority: P1)

A Riser finds a Lifter they want to learn from, clicks "Request Session", completes the 6-step booking flow (topic → calendar → message → confirmation), and submits a request. The session is created in PENDING state and appears in the Riser's upcoming sessions list.

**Why this priority**: Without session requests, no sessions happen and the platform's core value proposition is unreachable. Every other Sprint 5 feature depends on sessions existing. This is the highest-impact user journey.

**Independent Test**: Seed a Lifter with `profiles.availability` set to Monday–Friday 9–5. Sign in as a Riser, click "Request Session" on the Lifter's card, complete all 4 booking steps, submit. Verify a session row exists in the DB with `status = 'PENDING'` and correct `topic`, `message`, `scheduled_at`.

**Acceptance Scenarios**:

1. **Given** a Riser on a Lifter's public profile or expert card, **When** they click "Request Session", **Then** they are taken to Step 1 of the booking flow (topic selection).
2. **Given** Step 1, **When** the Riser types a topic (max 200 chars), **Then** they can proceed; if they exceed 200 chars, the input is blocked.
3. **Given** Step 1, **When** suggested topic chips are shown based on Lifter's expertise tags, **Then** clicking a chip populates the topic field.
4. **Given** Step 2 (calendar), **When** the page loads, **Then** available 60-minute slots for the Lifter for the next 14 days are shown; already-booked slots appear greyed out and unselectable.
5. **Given** Step 2, **When** the Riser's local timezone differs from the Lifter's, **Then** slots are shown in the Riser's local timezone with a timezone label; the Riser can switch timezone via a selector.
6. **Given** Step 3 (message), **When** the Riser types a note (max 500 chars), **Then** a character counter is visible; note is optional (Riser can proceed without filling it).
7. **Given** Step 4 (confirmation), **When** the page loads, **Then** the Riser sees: Lifter name and avatar, selected topic, selected date/time in their timezone, and message preview (or "No message" if blank).
8. **Given** Step 4, **When** the Riser clicks "Submit Request", **Then** a session row is created in the DB with `status = 'PENDING'`, the Riser sees the Step 5 post-submission screen, and the Lifter receives an in-app notification.
9. **Given** Step 5, **When** the Riser views it, **Then** they see "Request sent to [Lifter first name]", the 48-hour acceptance window noted, and a link to their upcoming sessions list.

---

### User Story 2 — Lifter Accepts or Declines a Session Request (Priority: P2)

A Lifter receives an in-app notification about a new session request, reviews the request details, and either accepts (session moves to SCHEDULED) or declines (session CANCELLED, Riser notified).

**Why this priority**: Completing the booking loop is the prerequisite for any session to happen. Without Lifter accept/decline, the PENDING state is a dead end. This directly unblocks US3 (video session).

**Independent Test**: Seed a PENDING session for `lifter-carol`. Sign in as `lifter-carol`, navigate to the notification or sessions page, accept the request. Verify the DB session row transitions to `status = 'SCHEDULED'` and both users have an activity feed entry.

**Acceptance Scenarios**:

1. **Given** a Lifter with a PENDING session request, **When** they view their notifications or sessions page, **Then** they see the request with: Riser name, topic, proposed date/time, and optional message.
2. **Given** a Lifter on the session request detail, **When** they click "Accept", **Then** the session moves to `status = 'SCHEDULED'`, both parties receive an in-app notification ("Session confirmed with [name] on [date]"), and a calendar link (`.ics` download) is available.
3. **Given** a Lifter on the session request detail, **When** they click "Decline", **Then** the session moves to `status = 'CANCELLED'`, the Riser receives an in-app notification ("Your session request was declined"), and the time slot is released.
4. **Given** a PENDING session that has not been accepted/declined within 48 hours of creation, **When** the expiry job runs, **Then** the session automatically moves to `status = 'CANCELLED'` and the Riser is notified.

---

### User Story 3 — Riser and Lifter Complete a Live Video Session (Priority: P3)

At the scheduled time, both the Riser and Lifter join the session room. They conduct their mentoring session via video, with controls (mute, camera off, end call), an in-call chat panel, and a visible session timer. The session automatically moves through IN_PROGRESS → COMPLETED states.

**Why this priority**: The video session is the core product experience — the moment of actual value exchange. Audio-only fallback is required by the constitution (Graceful Degradation for 100ms).

**Independent Test**: Seed a SCHEDULED session with a start time 1 minute from now. Sign in as both parties (two browser windows). Both click "Join session". Verify the video room loads, both video tiles are visible, the timer starts, and the session status updates to IN_PROGRESS in the DB.

**Acceptance Scenarios**:

1. **Given** a SCHEDULED session whose start time has arrived, **When** either participant clicks "Join session", **Then** a video room opens with both video tiles, in-call chat panel, control bar (mute, camera off, end call), and a session timer.
2. **Given** both participants have joined, **When** the session is active, **Then** the session status in the DB is `IN_PROGRESS` and `started_at` is recorded.
3. **Given** an active session where either participant's network bandwidth drops below 1 Mbps, **When** the condition persists for 5 seconds, **Then** the video feed is automatically replaced by an audio-only view with a visible "Audio-only mode" indicator.
4. **Given** a participant clicks "End call", **When** the call ends, **Then** the session moves to `status = 'COMPLETED'`, `ended_at` is recorded, XP is awarded to the Riser, the session is counted toward the Lifter's `lives_impacted`, and both participants are immediately shown the post-session feedback form.
5. **Given** a video room that fails to initialise (provider error), **When** the failure is detected, **Then** the user sees a "Retry" CTA and an "Offer to reschedule" link — never a blank screen (Constitution IX).

---

### User Story 4 — Users Submit Post-Session Feedback (Priority: P4)

Immediately after the call ends, both the Riser and Lifter are shown a feedback form. Feedback is stored and associated with the session. Submitting feedback triggers activity feed events.

**Why this priority**: Feedback drives quality signals for the matching algorithm (Sprint 6) and builds trust. It is prompted immediately while the session is fresh. Not blocking platform function but critical for data quality.

**Independent Test**: Complete a session between two seeded users. Verify both see the feedback form. Submit Riser feedback with 4 stars and free text. Verify a `session_feedback` row exists in DB linked to the session.

**Acceptance Scenarios**:

1. **Given** a COMPLETED session, **When** either participant views the feedback form, **Then** Riser sees: star rating (1–5), free text field, and "Would you request again?" (Yes/No). Lifter sees: star rating (1–5), "Did the Riser come prepared?" (Yes/No), and free text field.
2. **Given** a user submits feedback, **When** confirmed, **Then** a `session_feedback` row is created with the correct `author_type`, `session_id`, and submitted fields.
3. **Given** a user submits feedback, **When** confirmed, **Then** a `session_completed` activity feed event is created for both participants.
4. **Given** a user dismisses the feedback form without submitting, **When** they later visit their sessions list, **Then** a "Leave feedback" prompt is still visible for the completed session.

---

### User Story 5 — User Views the Activity Feed (Priority: P5)

Any authenticated user can visit `/activity` to see their full activity history. The Home page right sidebar (stub from Sprint 3) is now populated with the same feed limited to the most recent 10 events.

**Why this priority**: The activity feed surfaces all platform milestones and creates a sense of progress and momentum. It completes the Sprint 3 stub and feeds the engagement loop.

**Independent Test**: Seed a user with 15 activity events of mixed types. Navigate to `/activity`. Verify all 15 events appear in reverse chronological order with correct icons and relative timestamps.

**Acceptance Scenarios**:

1. **Given** a user with activity events, **When** they visit `/activity`, **Then** all their events are shown in reverse chronological order (newest first) with: type icon, description, relative timestamp ("2 hours ago"), and a link to the relevant resource.
2. **Given** the six activity feed event types (`session_completed`, `badge_earned`, `milestone_reached`, `level_up`, `verification_approved`, `streak_milestone`), **When** each appears in the feed, **Then** each has a distinct icon and appropriate description copy. (`session_reminder` is delivered via in-app notifications only — not in the activity feed.)
3. **Given** the Home page right sidebar, **When** it renders, **Then** it shows the user's 10 most recent activity events (replacing the Sprint 3 stub placeholder).
4. **Given** a new user with no activity, **When** they visit `/activity`, **Then** an empty state is shown: "No activity yet — complete a session to get started."

---

### User Story 6 — Lifter Submits for Verification (Priority: P6)

A Lifter with `verification_status = 'not_submitted'` navigates to their profile or settings and clicks "Submit for Verification". The system computes an automated score and creates a verification application record. If auto-approve/reject thresholds are met, the status is updated automatically.

**Why this priority**: Verification enables the trust badge that Risers rely on to select high-quality Lifters. Without verified Lifters, the Connect page's verification badge is meaningless.

**Independent Test**: Seed an unverified Lifter with LinkedIn URL, bio (200 chars), 12 years experience, 3 expertise areas, unique email. Click "Submit for Verification". Verify a `lifter_verifications` row is created with score 100 and status auto-approved.

**Acceptance Scenarios**:

1. **Given** a Lifter with `verification_status = 'not_submitted'`, **When** they click "Submit for Verification", **Then** the system computes the automated score and creates a `lifter_verifications` record.
2. **Given** a score ≥ 80, **When** the application is submitted, **Then** `profiles.verification_status` is automatically set to `'approved'` and an activity feed event `verification_approved` is created.
3. **Given** a score < 30, **When** the application is submitted, **Then** `profiles.verification_status` is automatically set to `'rejected'` and the Lifter sees "Your verification application was not approved. You may resubmit after updating your profile."
4. **Given** a score between 30–79, **When** the application is submitted, **Then** `profiles.verification_status` is set to `'pending'` and the Lifter sees "Your application is under review. You'll hear back within 3 business days."
5. **Given** a Lifter with an existing `'pending'` or `'approved'` status, **When** they visit the verification CTA, **Then** the CTA shows the current status (not a re-submit option).

---

### User Story 7 — Admin Reviews Verification Queue (Priority: P7)

An admin user navigates to `/admin/verification` and sees the queue of pending Lifter verification applications. They review each application's details and automated score, then Approve, Request More Info, or Reject. Every action is audit-logged.

**Why this priority**: Manual review covers the 30–79 score band where the automated system defers to human judgement. Without an admin review flow, these Lifters are stuck in perpetual `'pending'` status.

**Independent Test**: Seed 3 Lifters with `verification_status = 'pending'`. Sign in as an admin user, navigate to `/admin/verification`, approve one. Verify `profiles.verification_status = 'approved'` and an `audit_log` entry with `action = 'verification_approved'`.

**Acceptance Scenarios**:

1. **Given** an admin at `/admin/verification`, **When** the page loads, **Then** all Lifters with `verification_status = 'pending'` are listed with: name, profile summary, LinkedIn URL, bio excerpt, expertise areas, automated score, and score breakdown.
2. **Given** an admin clicks "Approve" on an application, **When** confirmed, **Then** `profiles.verification_status` is set to `'approved'`, the Lifter receives an in-app notification, and an `audit_log` entry is written with `action = 'verification_approved'`, `actor_user_id`, `entity_type = 'lifter_verification'`, `entity_id`.
3. **Given** an admin clicks "Reject" on an application, **When** confirmed, **Then** `profiles.verification_status` is set to `'rejected'`, the Lifter receives a notification, and an `audit_log` entry is written with `action = 'verification_rejected'`.
4. **Given** an admin clicks "Request More Info", **When** confirmed, **Then** `lifter_verifications.status` is set to `'info_requested'`, the Lifter is notified to update their profile, and an `audit_log` entry is written with `action = 'verification_info_requested'`.
5. **Given** a non-admin user attempts to access `/admin/verification`, **When** the request is made, **Then** they receive HTTP 403 and are redirected to their dashboard.

---

### User Story 8 — Session Reminders Fire Automatically (Priority: P8)

For every SCHEDULED session, three BullMQ reminder jobs are enqueued at T-24h, T-1h, and T-15min. Each job creates an in-app notification for both participants. Jobs are idempotent, retryable, and dead-lettered on failure.

**Why this priority**: Reminder jobs reduce no-shows — a critical metric for Lifter satisfaction and platform quality. They are background automation that requires no user interaction, placing them lowest in UI priority while being essential for reliability.

**Independent Test**: Seed a SCHEDULED session 2 hours in the future. Manually trigger the T-1h reminder job. Verify an in-app notification is created for both participants and the job logs include `session_id` and `reminder_type` but no PII.

**Acceptance Scenarios**:

1. **Given** a session transitions to `SCHEDULED`, **When** the transition event is processed, **Then** three reminder jobs are enqueued: `session-reminder` at T-24h, T-1h, and T-15min relative to `scheduled_at`.
2. **Given** a reminder job fires, **When** it executes, **Then** an in-app activity event of type `session_reminder` is created for both Riser and Lifter with the session details.
3. **Given** the same reminder job fires twice with the same `(session_id, reminder_type)` key, **When** the second execution runs, **Then** it is a no-op — no duplicate notification is created (idempotency guarantee).
4. **Given** a reminder job fails, **When** it has failed 3 times with exponential backoff, **Then** it is moved to the dead-letter queue and a monitoring alert is triggered. No PII appears in any job log.
5. **Given** a SCHEDULED session is subsequently CANCELLED, **When** the cancellation is processed, **Then** all pending reminder jobs for that session are removed from the queue.

---

### Edge Cases

- What if a Riser submits a session request but the Lifter deletes their account before accepting? → The pending session is automatically CANCELLED; the Riser receives a notification and is returned to the Connect page.
- What if both participants click "End call" simultaneously? → The session completes exactly once; the feedback form is shown to both. Idempotent end-session logic prevents double-completion.
- What if a user submits feedback twice for the same session? → The second submission is rejected with "You have already submitted feedback for this session."
- What if the video room token expires before a participant joins? → A fresh token is generated silently on join attempt; no error is shown to the user.
- What if a Lifter has no availability set in their profile? → The calendar step shows "No available slots in the next 14 days — contact the Lifter directly" and the Riser cannot proceed to submit a request.
- What if a session reminder job fires after the session has been CANCELLED? → The job checks current session status before sending; it silently exits if the session is no longer SCHEDULED. Idempotency is maintained.
- What if a Lifter submits for verification multiple times? → Only one active application is allowed per Lifter. A re-submit is only permitted after a `'rejected'` or `'info_requested'` decision (not while `'pending'` or `'approved'`).
- What if an admin is also a Lifter (Dual user with is_admin flag)? → Admin routes are access-controlled separately; their Lifter data is excluded from the verification queue they review (self-review prevented).
- What if the 100ms room fails to create when the session is SCHEDULED? → Retry the room creation up to 3 times with backoff. If all retries fail, session remains SCHEDULED with `video_room_id = null` and an alert is raised. Users see a "Retry joining" CTA when they attempt to join.
- What if a user's timezone changes between booking and session time? → The session is stored in UTC; both the booking confirmation and join link display times in the user's current local timezone at render time.
- What if a participant attempts to join more than 10 minutes after `scheduled_at` (e.g. they are running late) and the session is still SCHEDULED? → The "Join session" CTA remains visible until either a participant joins (transitioning to IN_PROGRESS) or the session is explicitly cancelled. The 10-minute window is the earliest the CTA appears (before scheduled_at), not a hard expiry for joining.

---

## Requirements *(mandatory)*

### Functional Requirements

**Session Booking**

- **FR-001**: The session booking flow MUST be accessible via a "Request Session" CTA on any expert card or public Lifter/Dual profile.
- **FR-002**: Step 1 (topic) MUST allow free-text input up to 200 characters. Suggested topic chips derived from the Lifter's `expertise_areas` MUST be displayed; clicking a chip populates the topic field.
- **FR-003**: Step 2 (calendar) MUST display the Lifter's available 60-minute slots for the next 14 consecutive days, computed from `profiles.availability` (weekly schedule) minus already-booked sessions. Slots already booked MUST appear greyed out and unselectable.
- **FR-004**: Step 2 MUST display slots in the Riser's local timezone with a visible timezone label. A timezone selector MUST allow the Riser to switch timezones; the displayed slots MUST update accordingly.
- **FR-005**: Step 3 (message) MUST present an optional free-text input (max 500 chars) with prompt copy "Share your context — what are you hoping to get from this session?" and a visible character counter.
- **FR-006**: Step 4 (confirmation) MUST display: Lifter avatar and name, selected topic, selected date/time (Riser's timezone), and message preview. A "Submit Request" CTA MUST create the session record.
- **FR-007**: On submission, the system MUST create a `sessions` row with `status = 'PENDING'`, `topic`, `message`, `scheduled_at` (in UTC), `riser_id`, `lifter_id`.
- **FR-008**: After submission, the Riser MUST see a post-submission confirmation screen noting the Lifter's name, the 48-hour acceptance window, and a link to their upcoming sessions.
- **FR-009**: On session creation, an in-app notification MUST be delivered to the Lifter with the session request details.
- **FR-010**: A unified `/sessions` page MUST be accessible to all authenticated users, listing their sessions by status (PENDING, SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED) in reverse chronological order. The page MUST be role-aware: Lifters see Accept/Decline CTAs on PENDING requests; Risers see a "Waiting for response" status indicator on their PENDING requests.

**Session Accept / Decline**

- **FR-011**: A Lifter MUST be able to view incoming PENDING session requests on the unified `/sessions` page, with each request showing: Riser avatar, name, topic, proposed date/time, and optional message.
- **FR-012**: Accepting a session MUST transition `status` to `'SCHEDULED'`, record `video_room_id` (100ms room created on SCHEDULED), notify both parties, and make a `.ics` calendar file available for download.
- **FR-013**: Declining a session MUST transition `status` to `'CANCELLED'`, release the time slot, and deliver an in-app notification to the Riser.
- **FR-014**: A PENDING session not accepted or declined within 48 hours of creation MUST be automatically CANCELLED by a BullMQ expiry job. The Riser MUST be notified.

**Video Session**

- **FR-015**: A "Join session" CTA MUST appear for both participants when the session is `SCHEDULED` and the current time is within 10 minutes before or after `scheduled_at`.
- **FR-016**: Joining a session MUST open a video room (via the 100ms SDK) with: Lifter and Riser video tiles, in-call chat panel (right sidebar on desktop, bottom sheet on mobile), mute button, camera-off button, end-call button, and a visible session timer counting up from zero.
- **FR-017**: On the first participant joining, session `status` MUST transition to `'IN_PROGRESS'` and `started_at` MUST be recorded.
- **FR-018**: When network bandwidth drops below 1 Mbps and persists for 5 seconds, the system MUST automatically switch to audio-only mode and display an "Audio-only mode" indicator. The user MUST NOT see a blank screen or unhandled error.
- **FR-019**: When a participant clicks "End call", session `status` MUST transition to `'COMPLETED'`, `ended_at` MUST be recorded, XP MUST be awarded to the Riser (via existing gamification logic), and the Lifter's `lives_impacted` count MUST be incremented.
- **FR-020**: On session completion, both participants MUST be immediately shown the post-session feedback form. If dismissed, a "Leave feedback" prompt MUST remain accessible from the sessions list.

**Post-Session Feedback**

- **FR-021**: The Riser feedback form MUST collect: star rating (1–5, required), free text (optional, max 1000 chars), and "Would you request again?" (Yes/No, required).
- **FR-022**: The Lifter feedback form MUST collect: star rating (1–5, required), "Did the Riser come prepared?" (Yes/No, required), and free text (optional, max 1000 chars).
- **FR-023**: Each user MUST be able to submit feedback exactly once per completed session. A second submission attempt MUST be rejected.
- **FR-024**: A `session_completed` activity feed event MUST be created for both participants when a session moves to COMPLETED.

**Activity Feed**

- **FR-025**: A full activity feed page MUST be accessible at `/activity` for authenticated users. Events MUST be displayed in reverse chronological order with: event type icon, description, relative timestamp, and a deep link to the relevant resource.
- **FR-026**: The Home page right sidebar (Sprint 3 stub) MUST be populated with the 10 most recent activity events for the authenticated user.
- **FR-027**: The following event types MUST be supported in the `activity_feed` table: `session_completed`, `badge_earned`, `milestone_reached`, `level_up`, `verification_approved`, `streak_milestone`. Note: `session_reminder` is delivered via `in_app_notifications` ONLY — it is an ephemeral notification (has `read_at`), not a permanent activity history entry, and MUST NOT be written to the `activity_feed` table.
- **FR-028**: Each event type MUST have a distinct icon and template-driven description (e.g., "You completed a session with Carol Smith — +150 XP").

**Lifter Verification**

- **FR-029**: A "Submit for Verification" CTA MUST be available to Lifters and Dual users with `verification_status = 'not_submitted'` or `'rejected'` or `'info_requested'`.
- **FR-030**: On submission, the system MUST compute an automated score (0–100) using: LinkedIn URL provided (25 pts), bio length 100–500 chars (20 pts), experience > 10 years (15 pts) / 5–10 years (10 pts), no duplicate email (15 pts), expertise areas ≥ 3 (25 pts).
- **FR-031**: Score ≥ 80 MUST auto-approve: set `verification_status = 'approved'`, create `verification_approved` activity event.
- **FR-032**: Score < 30 MUST auto-reject: set `verification_status = 'rejected'`, notify Lifter.
- **FR-033**: Score 30–79 MUST set `verification_status = 'pending'` and enqueue for admin review.
- **FR-034**: A `lifter_verifications` record MUST be created for every submission, storing: `lifter_id`, `score`, `score_breakdown` (JSON), `status`, `submitted_at`, `reviewed_at` (nullable), `reviewed_by` (nullable admin user ID).

**Admin Verification Queue**

- **FR-035**: An admin-only page MUST be accessible at `/admin/verification`, protected by an `is_admin` flag on the `users` table. Non-admins MUST receive HTTP 403.
- **FR-036**: The queue MUST list all Lifters with `verification_status = 'pending'`, showing: name, LinkedIn URL, bio excerpt, expertise areas, automated score, and score breakdown.
- **FR-037**: Admin MUST be able to Approve, Reject, or Request More Info on each application. Every action MUST write an `audit_log` entry: `actor_user_id`, `action` (verification_approved | verification_rejected | verification_info_requested), `entity_type = 'lifter_verification'`, `entity_id`.
- **FR-038**: The Lifter MUST receive an in-app notification for every admin decision.

**Session Reminders**

- **FR-039**: When a session transitions to `SCHEDULED`, three BullMQ jobs MUST be enqueued: `session-reminder` at T-24h, T-1h, and T-15min relative to `scheduled_at`.
- **FR-040**: Each reminder job MUST create in-app notifications for both Riser and Lifter. Jobs MUST be idempotent — keyed on `(session_id, reminder_type)`. Running the same job twice MUST be a no-op.
- **FR-041**: If a SCHEDULED session is CANCELLED before a reminder fires, all pending reminder jobs for that session MUST be removed from the queue.
- **FR-042**: Reminder jobs MUST follow Constitution XI: max 3 retries, exponential backoff, dead-letter queue on exhaustion, monitoring alert. No PII in job logs — log `session_id` and `reminder_type` only.

### Key Entities

- **Session**: `id`, `riser_id`, `lifter_id`, `status` (PENDING | SCHEDULED | IN_PROGRESS | COMPLETED | CANCELLED), `topic` (max 200 chars), `message` (max 500 chars, nullable), `scheduled_at` (UTC), `started_at` (nullable), `ended_at` (nullable), `video_room_id` (100ms room ID, nullable), `expires_at` (PENDING → CANCELLED deadline, 48h after creation), `created_at`.
- **SessionFeedback**: `id`, `session_id`, `author_user_id`, `author_type` (riser | lifter), `star_rating` (1–5), `free_text` (nullable, max 1000 chars), `would_request_again` (nullable boolean — Riser only), `riser_prepared` (nullable boolean — Lifter only), `created_at`. Unique on `(session_id, author_user_id)`.
- **LifterVerification**: `id`, `lifter_id`, `score` (0–100), `score_breakdown` (JSONB — {linkedin, bio, experience, nodup, expertise}), `status` (pending | approved | rejected | info_requested), `submitted_at`, `reviewed_at` (nullable), `reviewed_by` (nullable FK to users — admin).
- **ActivityEvent**: Already exists as `activity_feed` table. Sprint 5 adds new event types: `session_completed`, `session_reminder`, `verification_approved`. The `streak_milestone` type is also added. Each event links via `entity_id` + `entity_type` to the source resource.
- **InAppNotification** *(new)*: `id`, `user_id`, `type` (session_request | session_accepted | session_declined | session_cancelled | session_reminder | verification_approved | verification_rejected | verification_info_requested), `payload` (JSONB — no PII, entity references only), `read_at` (nullable), `created_at`.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Riser completes the full 6-step session booking flow in under 3 minutes from clicking "Request Session" to seeing the post-submission confirmation screen.
- **SC-002**: Lifter's in-app notification is inserted into the DB within 5 seconds of session request submission. It becomes visible in the Lifter's UI within the next 30-second poll cycle (worst-case 60 seconds end-to-end, bounded by the polling interval established in Sprint 5 clarification Q2).
- **SC-003**: Video session room is ready (both participants can see video tiles) within 10 seconds of clicking "Join session" on a stable connection.
- **SC-004**: Audio-only fallback activates automatically within 5 seconds of sustained < 1 Mbps bandwidth, without any manual action by the user.
- **SC-005**: Activity feed at `/activity` loads within 1 second for a user with up to 200 activity events.
- **SC-006**: Verification score is computed and the application record created within 2 seconds of the Lifter clicking "Submit for Verification".
- **SC-007**: Admin verification queue loads within 2 seconds for up to 100 pending applications.
- **SC-008**: Session reminder notifications are delivered within 60 seconds of the scheduled job fire time.
- **SC-009**: All new pages (`/sessions`, `/activity`, `/admin/verification`, video room) achieve Lighthouse ≥ 95 on Performance, Accessibility, and Best Practices.
- **SC-010**: Session state machine transitions are atomic — no session can be observed in an intermediate or invalid state (e.g., IN_PROGRESS without a `started_at`).
- **SC-011**: Test coverage ≥ 80% on backend business logic (session state machine, verification scoring, reminder jobs, feedback deduplication); ≥ 70% on frontend non-UI logic.

---

## Assumptions

- The `sessions` table exists from Sprint 1 with basic fields (`id`, `riser_id`, `lifter_id`, `status`, `created_at`, `scheduled_at`). Sprint 5 extends it with `topic`, `message`, `started_at`, `ended_at`, `video_room_id`, `expires_at`.
- `profiles.availability` (introduced in Sprint 4) stores the Lifter's weekly schedule as an array of day/start-time/end-time slots. Sprint 5 computes concrete available datetimes for the next 14 days by expanding this weekly template minus already-booked sessions.
- Notification delivery is in-app only in Sprint 5 (new `in_app_notifications` table). Email delivery via Postmark is deferred to Sprint 6 when the full notification dispatch system is built. Sprint 4 notification preferences govern email delivery only — they will be honoured in Sprint 6.
- The 100ms video SDK is a backend-generated JIT token. The room is created when the session moves to SCHEDULED; the token is generated fresh when each participant clicks "Join session".
- Calendar links are `.ics` file downloads (RFC 5545). No Google Calendar or Outlook API integration in Sprint 5.
- All session times are stored in UTC in the database. Timezone conversion to the user's local timezone is performed at render time client-side.
- An admin user is identified by `users.is_admin = true`. This boolean is set manually in the database for Sprint 5 (no admin management UI). The first admin is seeded via the Sprint 5 seed script.
- Feedback is voluntary — users are prompted but not gated. A Riser can request subsequent sessions with the same Lifter without having submitted feedback.
- The scoring heuristics in FR-030 use simple field-presence and length checks. No NLP, no LinkedIn API calls. "No duplicate email" means no other verified user has the same email.
- Session XP award amount is defined in `libs/constants/xp-levels.ts` (existing constant). The gamification engine from Sprint 2/3 is reused — no new XP logic needed.
- The activity feed's `session_reminder` event type is used for the reminder notification. The `InAppNotification` table is separate from `activity_feed` — notifications are ephemeral (have a `read_at` state), while activity feed entries are permanent history.
- The session state machine strictly follows this progression: PENDING → SCHEDULED → IN_PROGRESS → COMPLETED. CANCELLED is reachable from PENDING or SCHEDULED only. No backward transitions.
- The in-call chat is ephemeral (in-memory via 100ms SDK). Chat history is not persisted to the database in Sprint 5.
- Frontend session/notification updates are fetched via client-side polling every 30 seconds (calling `/api/notifications` and `/api/sessions`). No Server-Sent Events or WebSocket connections are used in Sprint 5.
- No notification bell or unread-count badge is added to the nav bar in Sprint 5. All notifications are surfaced through the `/activity` feed page and the `/sessions` page.
