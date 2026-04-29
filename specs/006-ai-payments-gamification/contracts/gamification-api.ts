/**
 * Gamification API Contract — Sprint 6
 * XP grants, badge awards, level information, and Lifter metrics.
 * All write operations are idempotent via DB UNIQUE constraints.
 */

// ─── XP ───────────────────────────────────────────────────────────────────────

export type XpActionType =
  | 'session_complete'
  | 'feedback_received'
  | 'profile_update'
  | 'milestone_reached'
  | 'referral'
  | 'streak_bonus';

export interface XpGrant {
  id: string;
  userId: string;
  actionType: XpActionType;
  sourceEntityId: string;
  xpAmount: number;         // base XP before multiplier
  multiplier: 1.0 | 1.2 | 1.5;
  effectiveXp: number;      // xpAmount × multiplier (rounded)
  createdAt: string;
}

// GET /api/gamification/xp — current XP state for authenticated user
export interface XpStatusResponse {
  userId: string;
  xpTotal: number;
  currentLevel: string;
  nextLevelThreshold: number | null;
  xpToNextLevel: number | null;
  streakDays: number;
  multiplier: 1.0 | 1.2 | 1.5;
  recentGrants: XpGrant[];
}

// ─── Badges ───────────────────────────────────────────────────────────────────

export type BadgeType =
  | 'first_session'
  | 'five_sessions'
  | 'ten_sessions'
  | 'first_milestone'
  | 'first_streak'
  | 'seven_day_streak'
  | 'twenty_one_day_streak'
  | 'profile_complete'
  | 'first_review_given'
  | 'referred_a_friend';

export interface BadgeRecord {
  id: string;
  userId: string;
  badgeType: BadgeType;
  awardedAt: string;
  displayName: string;
  iconKey: string;
  description: string;
}

// GET /api/gamification/badges
export interface BadgesResponse {
  earned: BadgeRecord[];
  available: Array<{ badgeType: BadgeType; displayName: string; iconKey: string; description: string; progress?: string }>;
}

// ─── Lifter Metrics ───────────────────────────────────────────────────────────

export interface LifterMetrics {
  userId: string;
  livesImpacted: number;        // unique Risers helped
  valueCreated: number;          // INR; sum(session_value × 0.85)
  returnRate: number;            // 0–1; Risers with ≥2 sessions / total unique Risers
  legacyScore: number;           // 0–100 composite
  lifterLevel: 'Mentor' | 'Guide' | 'Champion' | 'Legend';
  avgStarRating: number | null;  // 1–5
  totalSessions: number;
}

// GET /api/gamification/lifter-metrics
export type LifterMetricsResponse = LifterMetrics;
