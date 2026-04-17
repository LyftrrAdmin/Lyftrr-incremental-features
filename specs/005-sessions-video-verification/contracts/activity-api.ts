/**
 * Activity Feed API Contract — Sprint 5
 * Extends Sprint 3 activity_feed table with new event types.
 */

// ─── Activity Event Types ─────────────────────────────────────────────────────

// Sprint 3 types + Sprint 5 additions
export type ActivityEventType =
  // Existing (Sprint 3)
  | 'badge_earned'
  | 'milestone_reached'
  | 'level_up'
  | 'streak_milestone'
  // New in Sprint 5
  | 'session_completed'
  | 'session_reminder'
  | 'verification_approved';

// ─── Activity Event Object ────────────────────────────────────────────────────

export interface ActivityEvent {
  id: string;
  userId: string;
  eventType: ActivityEventType;
  entityType: string;  // e.g. 'session', 'badge', 'milestone', 'user', 'lifter_verification'
  entityId: string;    // FK to the entity; deep link anchor
  description: string; // pre-rendered display text e.g. "You completed a session with Carol Smith — +150 XP"
  iconKey: string;     // maps to icon in frontend icon registry (e.g. 'video', 'badge', 'star')
  deepLinkUrl: string; // e.g. "/sessions/uuid" or "/rise"
  createdAt: string;   // ISO UTC
}

// ─── Activity Feed Response ───────────────────────────────────────────────────

// GET /api/activity?limit=20&cursor=<ISO_timestamp>
export interface ActivityFeedResponse {
  events: ActivityEvent[];
  hasMore: boolean;
  nextCursor: string | null; // ISO timestamp of oldest event in this page
}

// ─── Sidebar Feed (Home page — Sprint 3 stub now populated) ──────────────────

// GET /api/activity/sidebar (returns last 10 events, no pagination)
export interface SidebarActivityResponse {
  events: ActivityEvent[]; // max 10
}
