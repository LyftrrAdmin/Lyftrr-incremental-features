/**
 * Career Trajectory AI API Contract — Sprint 6
 * AI-generated career milestones via Gemini 2.5 Pro.
 * Replaces Sprint 3 static seed data on the Rise page.
 */

// ─── Trajectory Milestone ─────────────────────────────────────────────────────

export interface TrajectoryMilestone {
  id: string;
  trajectoryId: string;
  order: number;                     // 1–6
  name: string;                      // max 60 chars
  description: string;               // max 300 chars
  estimatedMonths: number;
  skillsToDevelop: string[];
  recommendedActions: string[];
  rationale: string;                 // max 200 chars — human-readable AI rationale (Constitution II)
  completionPercent: number;         // 0–100; computed from user activity
  isUnlocked: boolean;
}

// ─── Career Trajectory ────────────────────────────────────────────────────────

export type TrajectoryStatus = 'generating' | 'ready' | 'failed' | 'archived';

export interface CareerTrajectory {
  id: string;
  userId: string;
  currentRole: string;
  goalRole: string;
  milestones: TrajectoryMilestone[];
  status: TrajectoryStatus;
  generatedAt: string | null;
  archivedAt: string | null;
}

// ─── Endpoints ────────────────────────────────────────────────────────────────

// GET /api/trajectory — returns active trajectory for authenticated Riser
// Returns { status: 'generating' } if generation in progress (frontend polls)
export interface TrajectoryResponse {
  trajectory: CareerTrajectory | null;
  canRefresh: boolean;           // true if last gen > 30 days ago (or Pro+ plan)
  nextRefreshAt: string | null;  // ISO-8601; null for Pro+ unlimited refresh
}

// POST /api/trajectory/refresh — triggers on-demand refresh
// Rate-limited: Pro/Free = 1 per 30 days; Pro+ = unlimited
export interface RefreshTrajectoryResponse {
  jobId: string;
  estimatedSeconds: number;      // 60
  previousTrajectoryArchived: boolean;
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
