// How many minutes before a session's scheduled start either participant may
// join its video room. Shared so the backend's join-window enforcement and
// every frontend "can I join yet" gate use the identical floor.
export const VIDEO_JOIN_EARLY_MINUTES = 5;
