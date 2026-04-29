# Research: Session Booking Flow, Video Sessions, Activity Feed, and Lifter Verification

**Feature**: 005-sessions-video-verification | **Date**: 2026-04-17

---

## Decision 1: 100ms SDK Integration Strategy

**Decision**: Backend creates and manages 100ms rooms via the 100ms Management REST API (no server-side SDK). Frontend uses `@100mslive/react-sdk` for the in-room experience. This is the **only new npm production package** in Sprint 5.

**Room lifecycle**:
1. Session transitions to `SCHEDULED` → backend calls `POST https://api.100ms.live/v2/rooms` using a management token (JWT signed with app access key + secret). Room ID is stored in `sessions.video_room_id`.
2. Participant clicks "Join session" → backend generates a short-lived participant token (JWT, 24h expiry) via `POST https://api.100ms.live/v2/auth-token` and returns it to the frontend.
3. Frontend passes the token to `@100mslive/react-sdk`'s `HMSRoomProvider` to join the room.

**Management token generation**: `jsonwebtoken` (already a backend dependency) signs a JWT with `{ app_access_key, room_id, role, user_id, type: 'management' }`. No additional HTTP library needed — `fetch()` is sufficient for the 100ms REST calls.

**Rationale**: The `@100mslive/react-sdk` is the official React wrapper that provides typed hooks (`useVideo`, `useHMSStore`, `useHMSActions`) and handles WebRTC state management. Writing a raw WebRTC integration from scratch would add ~500 lines of complex state management. On the backend, the REST API is simpler and avoids a backend SDK dependency that would inflate the Cloud Run image.

**Alternatives considered**:
- `@100mslive/hms-video-store` (JS SDK without React): More flexible but requires manual React bindings — rejected in favour of the official React SDK.
- Backend SDK (`@100mslive/server-sdk`): Rejected — the REST API for room creation is 2 endpoints; a full SDK adds unnecessary weight.
- WebRTC raw integration without 100ms: Rejected — constitution IV mandates 100ms for India PoPs.

---

## Decision 2: BullMQ Delayed Jobs for Session Reminders + Expiry

**Decision**: Use BullMQ's native `delay` option to schedule reminder jobs at the exact fire time. When a session transitions to `SCHEDULED`, enqueue 3 reminder jobs and 1 expiry job atomically:

```ts
// Fire times relative to session.scheduled_at
const offsets = { '24h': -24 * 3600 * 1000, '1h': -3600 * 1000, '15m': -15 * 60 * 1000 }
// For each type, enqueue with delay = fireTime - Date.now()
await reminderQueue.add('session-reminder', payload, {
  jobId: `session-reminder:${sessionId}:${reminderType}`,  // idempotency key
  delay: Math.max(0, fireTime - Date.now()),
})
```

**Idempotency via `jobId`**: BullMQ rejects duplicate `jobId`s with a no-op — running enqueue twice is safe. This satisfies FR-040 and Constitution XI without any additional deduplication logic.

**Cancellation**: On session CANCEL, call `await reminderQueue.remove(`session-reminder:${sessionId}:${type}`)` for all 3 reminder types and the expiry job. BullMQ's `remove` is a no-op if the job has already fired or does not exist.

**Session expiry job**: Same pattern — `jobId: `session-expiry:${sessionId}`` with `delay = session.expires_at - Date.now()`. Job checks current session status before acting; if already non-PENDING, it exits without writing.

**Alternatives considered**:
- Cron job polling for near-expiry sessions every minute: Works but wakes up O(n) times per minute regardless of load; jobId-based approach scales better and gives exact timing.
- Redis sorted sets for scheduling: Overkill — BullMQ already uses Redis internally.

---

## Decision 3: Calendar Slot Computation Algorithm

**Decision**: Server-side computation in `session.service.ts`. The algorithm expands `profiles.availability` (weekly schedule) into a flat array of concrete 60-minute slot start times for the next 14 calendar days, then subtracts already-booked slots.

**Algorithm**:
1. Load Lifter's `profiles.availability: AvailabilitySlot[]` — each slot is `{ day, startTime, endTime }`.
2. For each of the 14 upcoming days (today + 1 through today + 14 in the viewer's local date), check if the day-of-week matches any availability slot.
3. For each matching slot, generate 60-minute sub-slots from `startTime` to `endTime` (e.g., 09:00–17:00 → 09:00, 10:00, …, 16:00 = 8 slots).
4. Convert sub-slot local times to UTC timestamps.
5. Query `sessions` WHERE `lifter_id = X AND status IN ('PENDING', 'SCHEDULED', 'IN_PROGRESS') AND scheduled_at` covers the 14-day window.
6. Remove booked UTC timestamps from the available set.
7. Return `CalendarSlot[]` sorted ascending.

**Extracted as**: `computeAvailableSlots(lifterAvailability, bookedSessions, viewerTimezone, windowDays)` in `libs/utils/src/calendar-slots.ts` — pure function, unit-testable in isolation.

**Alternatives considered**:
- Client-side computation: Rejected — requires exposing raw `profiles.availability` and all session data to the browser; security concern if other sessions' data leaks.
- Pre-computed slot cache in Redis: Over-engineered for Sprint 5; compute on demand (<50ms for 14 days).

---

## Decision 4: ICS Calendar File Generation (No New Package)

**Decision**: Generate `.ics` files server-side using a template string function — no npm package. RFC 5545 ICS format for a single event is ~20 lines of text.

```ts
function generateIcsContent(session: Session, riserName: string, lifterName: string): string {
  // Returns RFC 5545 VCALENDAR text
}
```

**Endpoint**: `GET /api/sessions/:sessionId/calendar` — returns `Content-Type: text/calendar` with `Content-Disposition: attachment; filename=lyftrr-session.ics`. Protected by session membership check (only riser or lifter can download).

**Format**: Standard VCALENDAR with VEVENT: DTSTART (UTC), DTEND (DTSTART + 1 hour), SUMMARY, DESCRIPTION (topic + message excerpt), UID (`session-${sessionId}@lyftrr.com`), ORGANIZER.

**Rationale**: Adding `ical` or `ics` npm packages for a 20-line template is unnecessary. The generated output is deterministic and RFC-compliant for standard use. No Google Calendar or Outlook API integration in Sprint 5 (assumption 5 from spec).

**Alternatives considered**:
- `ical.js` npm package: Rejected — overkill for a single static event; adds 45KB to the bundle.
- Google Calendar API deeplink: Rejected — requires OAuth flow; spec explicitly deferred.

---

## Decision 5: In-App Notification Polling

**Decision**: React Query `useQuery` with `refetchInterval: 30_000` (30 seconds) for `/api/notifications?unread=false&limit=20`. No SSE or WebSocket in Sprint 5 (Clarification Q2). The sessions page additionally polls `/api/sessions` with the same interval.

**Notification write path**: `writeNotification(userId, type, payload)` utility function in `apps/backend/src/services/notification.service.ts`. Called synchronously within service functions (no queue) since notifications are not latency-critical beyond the 30s polling window.

**Marking read**: `PATCH /api/notifications/read` with `{ notificationIds: string[] }`. Called when the user visits the `/sessions` page or `/activity` page and the relevant notifications are visible.

**Rationale**: React Query's `refetchInterval` provides automatic polling with cache invalidation on tab focus. For Sprint 5 scale (hundreds of users), polling every 30 seconds is sufficient and avoids WebSocket infrastructure (connection management, reconnection logic, Pub/Sub for horizontal scaling).

**Alternatives considered**:
- Server-Sent Events (SSE): Better UX (real-time) but requires persistent HTTP connections per user; adds backend complexity (event emitter, connection registry) that is out of Sprint 5 scope.
- Long polling: More complex than short polling with marginal UX benefit for this use case.

---

## Decision 6: Admin Authentication — `is_admin` Flag

**Decision**: Add `is_admin BOOLEAN NOT NULL DEFAULT false` column to the `users` table via Sprint 5 migration. Backend `requireAdmin()` middleware: `getUser(req) → if (!user.is_admin) return res.status(403)`. Admin users seeded via `sprint-5-seed.ts` script.

**No new auth library**: The `requireAdmin()` check is 4 lines of code. Using `users.is_admin` avoids adding role-based access control (RBAC) infrastructure for a single admin route in Sprint 5.

**Seeding**: `UPDATE users SET is_admin = true WHERE email = 'admin@lyftrr.com'` in the Sprint 5 seed script. The email is not PII in logs (it's a fixed system email, not a real user's email).

**Alternatives considered**:
- Separate `admin_roles` table: Over-engineered for Sprint 5 where only one admin route exists.
- Clerk role/permission: Would require Clerk Organisations or custom claims — adds complexity; CLAUDE.md notes auth logic must be isolated behind the adapter layer, making this change non-trivial.

---

## Decision 7: New npm Packages (Exactly One)

**Decision**: Exactly **one new production npm package**: `@100mslive/react-sdk` (frontend only, see Decision 1). No backend npm additions.

**Packages evaluated and rejected**:
- `ical`/`ics` for ICS generation: Rejected (Decision 4 — template string sufficient).
- `date-fns` or `luxon` for timezone/slot computation: Rejected — `Intl.DateTimeFormat` (built-in) with `toLocaleDateString`/`toLocaleTimeString` handles the slot display. Slot computation uses UTC arithmetic only (no TZ library needed on the server).
- `@100mslive/server-sdk` for backend room creation: Rejected (Decision 1 — REST API sufficient).
- `socket.io` or `ws` for real-time: Rejected (Decision 5 — polling sufficient for Sprint 5).

**Bundle impact of `@100mslive/react-sdk`**: The SDK is code-split to the `/sessions/[id]/room` route only (dynamic import). It does not contribute to any other page's bundle weight. Constitution IV (< 500KB per route) is preserved.
