// Single source of truth for how long a trajectory-path generation job may
// run end to end (AI fetch + persist). Backend (apps/backend/src/config.ts)
// uses this as TRAJECTORY_JOB_DEADLINE_MS's default (still env-overridable
// per environment); the frontend (apps/frontend/src/lib/trajectory-paths.ts)
// derives its own polling/timeout ceiling from the same number instead of a
// second, independently hardcoded value — that duplication is exactly what
// let the two drift apart and made the UI dead-end at 60s while a job the
// backend explicitly allowed to run longer was still succeeding server-side
// (DRIFT-061, command-center/drift-log.md).
export const TRAJECTORY_JOB_DEADLINE_MS = 60_000;

// How long the frontend waits with no result before showing a non-blocking
// "still working" notice. This must never by itself end the wait or flip the
// UI to a failure state — only an authoritative backend signal (an SSE
// `failed`/`escalated` event, or a poll response reporting the job failed)
// may do that.
export const TRAJECTORY_SLOW_NOTICE_MS = 20_000;

// Purely client-side network/serialization slack on top of the backend's own
// job deadline — not something the backend needs to know about.
export const TRAJECTORY_CLIENT_MARGIN_MS = 15_000;

// The real give-up point for a trajectory-path generation wait — every
// frontend caller uses this same value instead of computing its own, so they
// can't drift relative to each other or to TRAJECTORY_JOB_DEADLINE_MS.
export const TRAJECTORY_HARD_TIMEOUT_MS =
  TRAJECTORY_JOB_DEADLINE_MS + TRAJECTORY_CLIENT_MARGIN_MS;

// Poll backstop budget sized to cover TRAJECTORY_HARD_TIMEOUT_MS (firstDelayMs
// 2000 + 29 * intervalMs 2500 ≈ 74.5s), not an arbitrary shorter default.
export const TRAJECTORY_POLL_MAX_ATTEMPTS = 30;
