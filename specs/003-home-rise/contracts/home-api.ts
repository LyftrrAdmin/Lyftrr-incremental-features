/**
 * Home Dashboard API Contracts
 *
 * GET /api/home
 *
 * Returns all data required to render the Home Dashboard for the authenticated user.
 * Response shape is discriminated by `userType` — frontend narrows the type before
 * accessing user-type-specific fields.
 *
 * Backend logic:
 *   1. Authenticate via requireAuth() (Clerk adapter)
 *   2. Load user record (user_type), profile row, sessions, activity feed
 *   3. Return the matching response shape based on user_type
 *
 * All types MUST be added to libs/types/src/index.ts as Zod schemas.
 * Backend validates responses; frontend consumes same types (Constitution §X).
 */

import type { SkillKey } from '../../../libs/constants/skills';

// ─── Shared fields across all user types ─────────────────────────────────────

export interface HomeDataBase {
  userType: 'riser' | 'lifter' | 'dual';
  greeting: {
    firstName: string;
  };
  upcomingSession: UpcomingSessionData | null;
  activityFeed: ActivityFeedItemData[];   // last 5, ordered by createdAt desc
  quickStats: QuickStatsData;
  priorityActions: PriorityActionData[];  // always 3 static stubs in Sprint 3
}

// ─── Upcoming Session ─────────────────────────────────────────────────────────

export interface UpcomingSessionData {
  sessionId: string;
  expertName: string;
  expertAvatarUrl: string | null;
  topic: string;
  scheduledAt: string; // ISO 8601
}

// ─── Activity Feed ────────────────────────────────────────────────────────────

export type ActivityEventType =
  | 'session_completed'
  | 'badge_earned'
  | 'milestone_reached';

export interface ActivityFeedItemData {
  id: string;
  eventType: ActivityEventType;
  description: string;
  createdAt: string; // ISO 8601
}

// ─── Quick Stats ──────────────────────────────────────────────────────────────

export interface QuickStatsData {
  totalSessions: number;
  /** COUNT of sessions with status='completed' for the current calendar month */
  sessionsThisMonth: number;
  matchQualityAvgPct: number; // 0–100
}

// ─── Priority Actions (Sprint 3 static stubs) ─────────────────────────────────

export interface PriorityActionData {
  id: string;
  title: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
}

// ─── Riser-specific fields ────────────────────────────────────────────────────

export interface XpProgressData {
  currentXp: number;
  levelName: string;
  nextLevelThreshold: number; // XP required for the next level
}

export interface RoiTodayData {
  sessionsCompletedToday: number;
  totalValueTodayInr: number; // sessionsCompletedToday × SESSION_VALUE_INR
}

export interface StreakData {
  currentStreakDays: number;
  longestStreakDays: number;
  lastActiveAt: string | null; // ISO 8601 date string
}

// ─── Lifter-specific fields ───────────────────────────────────────────────────

export interface LifterImpactData {
  livesImpacted: number;         // total unique Risers helped
  valueCreatedTotal: number;     // in INR
  valueCreatedThisMonth: number; // in INR
  returnRatePct: number;         // 0–100
  legacyScore: number;           // composite 0–100
}

// ─── Discriminated union response shapes ─────────────────────────────────────

export interface RiserHomeData extends HomeDataBase {
  userType: 'riser';
  xpProgress: XpProgressData;
  roiToday: RoiTodayData;
  streak: StreakData;
}

export interface LifterHomeData extends HomeDataBase {
  userType: 'lifter';
  impact: LifterImpactData;
}

export interface DualHomeData extends HomeDataBase {
  userType: 'dual';
  // Both panels available; frontend selects active panel via client-side toggle
  riserPanel: {
    xpProgress: XpProgressData;
    roiToday: RoiTodayData;
    streak: StreakData;
  };
  lifterPanel: {
    impact: LifterImpactData;
  };
}

export type HomeResponse = RiserHomeData | LifterHomeData | DualHomeData;

// ─── HTTP error response ──────────────────────────────────────────────────────
// { success: false; error: string; code: 'UNAUTHORIZED' | 'INTERNAL_ERROR' }
