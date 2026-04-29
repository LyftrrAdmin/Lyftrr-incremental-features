/**
 * Connect Page API Contracts
 *
 * GET /api/connect/experts   — expert discovery grid
 * GET /api/connect/network   — connections / peers for the authenticated user
 *
 * Both endpoints require a valid Clerk session cookie. Return 401 if unauthenticated.
 * Expert grid applies server-side privacy filtering (FR-009).
 * Match % is computed client-side using computeMatchScore() from libs/utils/match-score.
 *
 * All types MUST be added to libs/types/src/index.ts as Zod schemas.
 */

import type { SkillKey } from '../../../libs/constants/skills';

// ─── Expert Card ──────────────────────────────────────────────────────────────

/**
 * Shape of one expert card returned by GET /api/connect/experts.
 * All fields required for the 5-signal client-side match % computation are included.
 */
export interface ExpertCardData {
  userId: string;
  username: string;
  firstName: string;
  lastName: string;
  role: string;
  company: string;
  userType: 'lifter' | 'dual';
  avatarUrl: string | null;
  expertiseTags: SkillKey[];       // up to 5 displayed; full list used for match %
  verificationStatus: 'approved' | 'pending' | 'rejected' | 'not_submitted';
  totalSessions: number;
  lastActiveAt: string | null;     // ISO 8601
  // Fields used by computeMatchScore() — must be present even if not displayed on card
  industry: string | null;
  experienceYears: number;
  currentXp: number;               // for XP level proximity signal
}

/** Query parameters accepted by GET /api/connect/experts */
export interface ExpertsQueryParams {
  industry?: string;
  expertise?: SkillKey;            // filter by a single expertise tag
  availability?: 'today' | 'this_week' | 'any';
  experienceLevel?: 'junior' | 'mid' | 'senior' | 'executive'; // maps to year ranges
  sort?: 'most_sessions' | 'recently_active'; // 'best_match' is client-side post-sort
  page?: number;                   // 1-indexed, default 1
  limit?: number;                  // default 20, max 50
}

/** Response from GET /api/connect/experts */
export interface ExpertsResponse {
  experts: ExpertCardData[];
  total: number;
  page: number;
  limit: number;
}

// ─── Network Tab ─────────────────────────────────────────────────────────────

/** A Riser the Lifter has helped (Lifter Network tab) */
export interface ConnectionCardData {
  userId: string;
  username: string;
  firstName: string;
  lastName: string;
  role: string;
  avatarUrl: string | null;
  sharedSkills: SkillKey[];        // intersection of viewer.currentSkills + connection skills
  sessionsCount: number;           // number of completed sessions together
}

/** A peer Riser with a similar trajectory (Riser Network tab) */
export interface PeerCardData {
  userId: string;
  username: string;
  firstName: string;
  lastName: string;
  currentRole: string;
  goalRole: string;
  avatarUrl: string | null;
  sharedSkills: SkillKey[];
  peerMatchScore: number;          // 0–100, computed server-side for peer ranking
}

/**
 * Response from GET /api/connect/network.
 * Discriminated by userType — only the relevant field is populated.
 */
export interface NetworkResponse {
  userType: 'riser' | 'lifter' | 'dual';
  connections: ConnectionCardData[] | null;  // Lifter/Dual: Risers helped; null for pure Riser
  peers: PeerCardData[] | null;              // Riser/Dual: peer Risers; null for pure Lifter
}

// ─── Match Score Input (client-side computation) ─────────────────────────────

/**
 * Viewer's own data required to compute match % against an ExpertCardData.
 * Sourced from the viewer's own profile (already loaded on page).
 */
export interface ViewerMatchData {
  currentSkills: SkillKey[];
  industry: string | null;
  experienceYears: number;
  goalRole: string | null;
  currentXp: number;
}

// ─── HTTP error response ──────────────────────────────────────────────────────
// { success: false; error: string; code: 'UNAUTHORIZED' | 'INTERNAL_ERROR' }
