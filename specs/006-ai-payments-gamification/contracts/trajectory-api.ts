/**
 * Career Trajectory AI API Contract — Sprint 6
 * Updated 2026-04-20: multi-path comparison (Screen G), tier-based server-side
 * content gating, 7-day refinement cooldown, animated loading screen support.
 */

import type { PlanSlug } from './payments-api';

// ─── Trajectory Path Options (Screen G — multi-path comparison) ───────────────

export type EffortLevel = 'low' | 'medium' | 'high';

/** One of 3–4 path cards shown on Screen G for user selection */
export interface TrajectoryPathOption {
  id: string;
  generationId: string;          // groups all paths from one generation run
  pathName: string;              // e.g. "Senior Product Manager — Growth Stage"
  matchScorePct: number;         // 0–100
  salaryMinInr: number;
  salaryMaxInr: number;
  roiIndicator: string;          // e.g. "3.2x ROI"
  timelineMonths: number;
  skillGapCount: number;
  effortLevel: EffortLevel;
  isSelected: boolean;
}

// GET /api/trajectory/paths — returns current set of path options for Riser
export interface TrajectoryPathsResponse {
  generationId: string | null;
  paths: TrajectoryPathOption[];
  status: 'generating' | 'ready' | 'failed';
}

// POST /api/trajectory/paths/:pathId/select — Riser selects a path from Screen G
export interface SelectTrajectoryPathResponse {
  selectedPathId: string;
  trajectoryStatus: 'generating' | 'ready'; // 'generating' while milestones are built
}

// ─── Trajectory Milestone ─────────────────────────────────────────────────────

/** Full milestone — returned for rise/accelerate plan users */
export interface TrajectoryMilestoneFull {
  id: string;
  trajectoryId: string;
  order: number;                     // 1–6
  name: string;                      // max 60 chars
  description: string;               // max 300 chars — GATED for discover tier
  estimatedMonths: number;
  skillsToDevelop: string[];         // GATED for discover tier
  recommendedActions: string[];
  rationale: string;                 // max 200 chars — Constitution II
  completionPercent: number;         // 0–100
  isUnlocked: boolean;
}

/** Redacted milestone — returned for discover tier (server-side gating) */
export interface TrajectoryMilestoneGated {
  id: string;
  trajectoryId: string;
  order: number;
  name: string;                      // visible
  estimatedMonths: number;           // visible
  completionPercent: number;
  isUnlocked: boolean;
  isGated: true;                     // discriminator — client renders upgrade CTA
}

export type TrajectoryMilestone = TrajectoryMilestoneFull | TrajectoryMilestoneGated;

// ─── Career Trajectory (Screen G2 — detailed reveal) ─────────────────────────

export type TrajectoryStatus = 'generating' | 'ready' | 'failed' | 'archived';

/** Full trajectory — returned for rise/accelerate plan users */
export interface CareerTrajectoryFull {
  id: string;
  userId: string;
  selectedPathId: string;
  currentRole: string;
  goalRole: string;
  salaryMinInr: number;
  salaryMaxInr: number;
  milestones: TrajectoryMilestoneFull[];
  skillGaps: string[];               // GATED for discover tier
  yearBySalary: Record<string, number>; // GATED for discover tier — e.g. { "Year 1": 1200000 }
  status: TrajectoryStatus;
  generatedAt: string | null;
  lastRefinedAt: string | null;
  archivedAt: string | null;
}

/** Gated trajectory — returned for discover tier (server-side enforced) */
export interface CareerTrajectoryGated {
  id: string;
  userId: string;
  selectedPathId: string;
  currentRole: string;
  goalRole: string;
  salaryMinInr: number;
  salaryMaxInr: number;
  milestones: TrajectoryMilestoneGated[];
  // skillGaps, yearBySalary intentionally absent — not returned for discover tier
  status: TrajectoryStatus;
  generatedAt: string | null;
  lastRefinedAt: string | null;
  isGated: true;
  upgradeCtaText: string;            // e.g. "Upgrade to Rise to unlock full trajectory"
}

export type CareerTrajectory = CareerTrajectoryFull | CareerTrajectoryGated;

// ─── Refinement ───────────────────────────────────────────────────────────────

export interface RefinementCooldownStatus {
  canRefine: boolean;
  cooldownDays: number;              // 7 for rise plan; 0 for accelerate
  nextRefineAt: string | null;       // ISO-8601; null if canRefine is true
  isFirstRefinement: boolean;        // true if never refined (no cooldown applies)
}

// GET /api/trajectory/refinement-status
export type RefinementStatusResponse = RefinementCooldownStatus;

// POST /api/trajectory/refine — triggers refinement; returns to multi-path comparison
// Rate-limited: 7-day cooldown for discover/rise; unlimited for accelerate
export interface RefineTrajectoryRequest {
  targetRole?: string;               // optional overrides
  timelineMonths?: number;
  freeTextRequest?: string;          // max 500 chars — "What would you like to change?"
}

export interface RefineTrajectoryResponse {
  generationId: string;              // new generation run ID — frontend navigates to Screen G
  estimatedSeconds: number;          // 60
  previousTrajectoryArchived: boolean;
  cooldownStatus: RefinementCooldownStatus;
}

// ─── GET /api/trajectory — active trajectory for authenticated Riser ──────────

export interface TrajectoryResponse {
  trajectory: CareerTrajectory | null;
  pathOptions: TrajectoryPathOption[];  // empty if path already selected
  refinementStatus: RefinementCooldownStatus;
  userPlan: PlanSlug;
}

// ─── Legacy Trajectory (Lifters) ──────────────────────────────────────────────

export interface LegacyMilestone {
  id: string;
  order: number;
  name: string;
  description: string;
  rationale: string;
  completionPercent: number;
  achievedAt: string | null;
}

export interface LegacyTrajectory {
  id: string;
  lifterId: string;
  impactGoal: string;
  milestones: LegacyMilestone[];
  status: TrajectoryStatus;
  generatedAt: string | null;
}

// GET /api/trajectory/legacy — Lifter-facing legacy trajectory
export interface LegacyTrajectoryResponse {
  trajectory: LegacyTrajectory | null;
  status: TrajectoryStatus;
}
