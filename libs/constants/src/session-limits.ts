// Max length of a Riser's free-form notes/expectations attached to a session
// booking request.
export const SESSION_TOPIC_NOTES_MAX_LENGTH = 1000;

// A cancellation (by either party, at any status — PENDING, ACCEPTED, or
// SCHEDULED) is fully refundable only when it happens at least this many
// hours before the session's own scheduled_at; inside the window it's
// non-refundable. Shared so the booking-confirmed cancellation-policy copy
// and the backend's actual refund decision can never drift apart.
export const SESSION_CANCELLATION_REFUND_WINDOW_HOURS = 24;
