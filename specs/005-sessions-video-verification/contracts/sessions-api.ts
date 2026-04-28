/**
 * Sessions API Contract — Sprint 5
 * Shared types between frontend and backend.
 * Backend validates with Zod schemas derived from these interfaces.
 * Frontend consumes directly from libs/types.
 */

// ─── Enums ───────────────────────────────────────────────────────────────────

export type SessionStatus =
  | 'PENDING'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

// ─── Calendar Slots ───────────────────────────────────────────────────────────

export interface CalendarSlotsRequest {
  lifterId: string;
  timezone: string; // IANA timezone string e.g. "Asia/Kolkata"
}

export interface CalendarSlot {
  startAt: string;    // ISO 8601 UTC timestamp
  endAt: string;      // startAt + 60 minutes
  available: boolean; // false = greyed out (already booked)
}

export interface CalendarSlotsResponse {
  slots: CalendarSlot[];
  lifterTimezone: string;
  windowDays: 14;
}

// ─── Session Creation (Booking Flow) ─────────────────────────────────────────

export interface CreateSessionRequest {
  lifterId: string;
  topic: string;        // max 200 chars
  scheduledAt: string;  // ISO 8601 UTC — must match an available slot
  message?: string;     // max 500 chars, optional
}

// ─── Session Object ───────────────────────────────────────────────────────────

export interface Session {
  id: string;
  riserId: string;
  lifterId: string;
  status: SessionStatus;
  topic: string;
  message: string | null;
  scheduledAt: string;    // ISO 8601 UTC
  startedAt: string | null;
  endedAt: string | null;
  expiresAt: string;      // PENDING expiry deadline
  videoRoomId: string | null;
  createdAt: string;
  // Joined fields for display
  riser: SessionParticipant;
  lifter: SessionParticipant;
}

export interface SessionParticipant {
  id: string;
  name: string;
  avatarUrl: string | null;
  currentRole: string | null;
}

// ─── Sessions List ────────────────────────────────────────────────────────────

export interface SessionsListResponse {
  sessions: Session[];
  total: number;
}

// ─── Session Detail ───────────────────────────────────────────────────────────

export interface SessionDetailResponse {
  session: Session;
  canJoin: boolean;       // true if now is within 10 min window of scheduledAt
  hasGivenFeedback: boolean;
  calendarDownloadUrl: string | null; // null until SCHEDULED
}

// ─── Accept / Decline ─────────────────────────────────────────────────────────

// POST /api/sessions/:sessionId/accept — no body
export interface AcceptSessionResponse {
  session: Session;
  calendarDownloadUrl: string;
}

// POST /api/sessions/:sessionId/decline — no body
export interface DeclineSessionResponse {
  session: Pick<Session, 'id' | 'status'>;
}

// ─── Join Session ─────────────────────────────────────────────────────────────

// GET /api/sessions/:sessionId/join-token
export interface JoinSessionResponse {
  roomId: string;       // 100ms room ID
  authToken: string;    // short-lived participant JWT for 100ms SDK
  peerId: string;       // userId — used as 100ms peer name
  role: 'host' | 'guest'; // host = Lifter, guest = Riser
}

// ─── End Session ─────────────────────────────────────────────────────────────

// POST /api/sessions/:sessionId/end — no body
export interface EndSessionResponse {
  session: Pick<Session, 'id' | 'status' | 'endedAt'>;
  xpAwarded: number | null; // non-null for Riser
}
