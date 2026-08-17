// Single source of truth for how long a trajectory-path generation job may
// run end to end (AI fetch + persist). Backend (apps/backend/src/config.ts)
// uses this as TRAJECTORY_JOB_DEADLINE_MS's default (still env-overridable
// per environment); the frontend (apps/frontend/src/lib/trajectory-paths.ts)
// derives its own notice thresholds from the same number instead of a
// second, independently hardcoded value — that duplication is exactly what
// let the two drift apart and made the UI dead-end at 60s while a job the
// backend explicitly allowed to run longer was still succeeding server-side
// (DRIFT-061, command-center/drift-log.md).
export const TRAJECTORY_JOB_DEADLINE_MS = 60_000;

// Truth about whether a job succeeded or failed lives on the backend only —
// these thresholds change what the frontend *shows* while waiting, never
// whether it keeps waiting. Neither one aborts a connection, stops polling,
// or declares failure; only an authoritative backend signal (an SSE
// `failed`/`escalated` event, or a poll response reporting the job failed)
// may end the wait as a failure. See CLAUDE.md's "truth must live in exactly
// one place" rule.

// How long the frontend waits with no result before showing a first,
// non-blocking "still working" notice.
export const TRAJECTORY_SLOW_NOTICE_MS = 20_000;

// Purely client-side network/serialization slack on top of the backend's own
// job deadline — not something the backend needs to know about.
export const TRAJECTORY_CLIENT_MARGIN_MS = 15_000;

// How long the frontend waits before showing a second, still non-blocking
// notice ("this is taking unusually long, feel free to check back") — well
// past the backend's own job deadline, not an arbitrary shorter guess. The
// wait and the polling continue regardless; this only changes the copy.
export const TRAJECTORY_STALE_NOTICE_MS =
  TRAJECTORY_JOB_DEADLINE_MS + TRAJECTORY_CLIENT_MARGIN_MS;

// Size of one poll backstop batch (firstDelayMs 2000 + 29 * intervalMs 2500
// ≈ 74.5s) — callers loop this indefinitely rather than truncating after one
// batch, since exhausting a batch with no ready/failed signal means we still
// don't know the outcome, not that it failed.
export const TRAJECTORY_POLL_MAX_ATTEMPTS = 30;
