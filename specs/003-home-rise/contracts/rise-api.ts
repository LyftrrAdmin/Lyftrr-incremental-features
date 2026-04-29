/**
 * Rise (Trajectory) Page API Contracts
 *
 * GET /api/rise
 *
 * Returns trajectory data for the authenticated user.
 * Response is discriminated by `userType` — a Riser sees their career trajectory,
 * a Lifter sees their legacy trajectory, a Dual sees both.
 *
 * Backend logic:
 *   1. Authenticate via requireAuth()
 *   2. Load user_type from users table
 *   3. For Riser/Dual: load career_trajectories + trajectory_milestones
 *   4. For Lifter/Dual: load legacy_trajectories + legacy_milestones
 *   5. Compute skills gap (profiles.current_skills vs career_trajectories.goal_skills)
 *   6. Return discriminated response
 *
 * All types MUST be added to libs/types/src/index.ts as Zod schemas.
 */

import type { SkillKey } from '../../../libs/constants/skills';

// ─── Career Trajectory (Riser / Dual) ────────────────────────────────────────

export interface TrajectoryMilestoneData {
  id: string;
  name: string;
  description: string;
  completionPct: number;   // 0–100
  isUnlocked: boolean;
  orderIndex: number;      // 1-based
}

export interface SkillsGapData {
  /**
   * Skills the user currently has.
   * Sourced from profiles.current_skills (JSON array of SkillKey slugs).
   * Display labels resolved via SKILLS[key].label at render time.
   */
  have: SkillKey[];
  /**
   * Skills required for the goal role that the user does NOT yet have.
   * Computed as: career_trajectories.goal_skills − profiles.current_skills
   */
  need: SkillKey[];
}

export interface CareerTrajectoryData {
  currentRole: string;
  goalRole: string;
  estimatedMonths: number;          // e.g., 18
  projectedLpaUplift: number;       // in INR lakhs per annum
  milestones: TrajectoryMilestoneData[];
  milestonesCompleted: number;      // count of is_unlocked=true milestones
  milestonesTotal: number;
  skillsGap: SkillsGapData;
}

// ─── Legacy Trajectory (Lifter / Dual) ───────────────────────────────────────

export interface LegacyMilestoneData {
  id: string;
  name: string;
  isCompleted: boolean;
  completedAt: string | null; // ISO 8601
  orderIndex: number;
}

export interface LegacyTrajectoryData {
  impactGoalLabel: string;          // e.g., "Help 100 Risers"
  impactGoalTarget: number;         // e.g., 100
  currentImpactCount: number;       // e.g., 47
  totalValueCreated: number;        // in INR
  valueCreatedThisMonth: number;    // in INR
  milestones: LegacyMilestoneData[];
}

// ─── Discriminated union response shapes ─────────────────────────────────────

export interface RiserRiseData {
  userType: 'riser';
  careerTrajectory: CareerTrajectoryData;
}

export interface LifterRiseData {
  userType: 'lifter';
  legacyTrajectory: LegacyTrajectoryData;
}

export interface DualRiseData {
  userType: 'dual';
  // Both trajectories available; frontend selects active view via client-side toggle
  careerTrajectory: CareerTrajectoryData;
  legacyTrajectory: LegacyTrajectoryData;
}

export type RiseResponse = RiserRiseData | LifterRiseData | DualRiseData;

// ─── HTTP error response ──────────────────────────────────────────────────────
// { success: false; error: string; code: 'UNAUTHORIZED' | 'TRAJECTORY_NOT_FOUND' | 'INTERNAL_ERROR' }
//
// TRAJECTORY_NOT_FOUND (HTTP 404): user has no career_trajectories row yet.
// Frontend MUST handle this gracefully (FR edge case: "Your trajectory is being generated").
