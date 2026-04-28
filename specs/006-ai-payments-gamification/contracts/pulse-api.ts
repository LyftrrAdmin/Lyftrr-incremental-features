/**
 * Pulse AI API Contract — Sprint 6
 * Proactive insight delivery on the Home page.
 * Insights replace the Priority Actions section (Sprint 3 stub).
 * Max 3 per page request; idempotent by (user_id, insight_type, triggering_event_id).
 */

// ─── Insight Types ────────────────────────────────────────────────────────────

export type PulseInsightType =
  | 'nudge'
  | 'session_prep'
  | 'progress_summary'
  | 'match_suggestion'
  | 'resource_recommendation'
  | 'milestone_alert'
  | 'streak_celebration'
  | 'next_step_guidance';

export interface PulseInsightContent {
  title: string;
  description: string;
  rationale: string;   // human-readable explanation — why this insight was generated (Constitution II)
  ctaUrl: string;
  ctaLabel: string;
}

export interface PulseInsight {
  id: string;
  userId: string;
  insightType: PulseInsightType;
  triggeringEventId: string;
  content: PulseInsightContent;
  deliveredAt: string;        // ISO-8601
  dismissedAt: string | null;
}

// ─── Home Page Insights ───────────────────────────────────────────────────────

// GET /api/pulse/insights — called on Home page load; returns up to 3 insights
// 10 req/min per user (rate-limited)
export interface PulseInsightsResponse {
  insights: PulseInsight[];  // 0–3 items
  generatedAt: string;
  fromCache: boolean;        // true if insights from DB; false if freshly generated
}

// POST /api/pulse/insights/:id/dismiss — user dismisses an insight card
export interface DismissInsightResponse {
  id: string;
  dismissedAt: string;
}

// ─── Pub/Sub Push Webhook (internal) ─────────────────────────────────────────

// POST /api/pulse/events — receives Cloud Pub/Sub push messages
// Validated via OIDC token in Authorization header (not exposed to frontend)
export type PulseEventType =
  | 'session.completed'
  | 'session.upcoming'
  | 'profile.updated'
  | 'streak.milestone';

export interface PulseEventPayload {
  eventType: PulseEventType;
  userId: string;
  entityId: string;    // session_id, profile_id, etc. — no PII
  occurredAt: string;
}
