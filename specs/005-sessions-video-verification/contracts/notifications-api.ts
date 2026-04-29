/**
 * Notifications API Contract — Sprint 5
 * In-app notification polling. Frontend polls every 30 seconds.
 */

// ─── Notification Types ───────────────────────────────────────────────────────

export type NotificationType =
  | 'session_request'        // new PENDING session for a Lifter
  | 'session_accepted'       // Riser: Lifter accepted
  | 'session_declined'       // Riser: Lifter declined
  | 'session_cancelled'      // Either party: cancelled
  | 'session_reminder'       // T-24h, T-1h, T-15m automated reminder
  | 'verification_approved'  // Lifter: admin approved
  | 'verification_rejected'  // Lifter: admin rejected
  | 'verification_info_req'; // Lifter: admin requested more info

// ─── Notification Payload Shapes (no PII — entity IDs only) ──────────────────

export interface SessionRequestPayload {
  sessionId: string;
  lifterId: string;
  riserId: string;
  scheduledAt: string; // ISO UTC
}

export interface SessionReminderPayload {
  sessionId: string;
  reminderType: '24h' | '1h' | '15m';
  scheduledAt: string;
}

export interface VerificationPayload {
  verificationId: string;
  lifterId: string;
}

export type NotificationPayload =
  | SessionRequestPayload
  | SessionReminderPayload
  | VerificationPayload
  | Record<string, string>; // fallback for simple notifications

// ─── Notification Object ──────────────────────────────────────────────────────

export interface InAppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  payload: NotificationPayload;
  readAt: string | null; // null = unread
  createdAt: string;
}

// ─── List Notifications ───────────────────────────────────────────────────────

// GET /api/notifications?limit=20&cursor=<ISO_timestamp>
export interface NotificationsResponse {
  notifications: InAppNotification[];
  unreadCount: number;
  hasMore: boolean;
  nextCursor: string | null;
}

// ─── Mark Read ────────────────────────────────────────────────────────────────

// PATCH /api/notifications/read
export interface MarkNotificationsReadRequest {
  notificationIds: string[]; // max 50 per request
}

export interface MarkNotificationsReadResponse {
  markedCount: number;
}
