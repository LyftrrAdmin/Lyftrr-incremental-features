// How many minutes before a session's scheduled start either participant may
// join its video room. Shared so the backend's join-window enforcement and
// every frontend "can I join yet" gate use the identical floor.
export const VIDEO_JOIN_EARLY_MINUTES = 5;

// How many minutes past a session's scheduled end either participant may still
// join/rejoin its video room (covers a call running long). Shared for the same
// reason as VIDEO_JOIN_EARLY_MINUTES — one number, not a duplicated literal.
export const VIDEO_JOIN_LATE_MINUTES = 10;
