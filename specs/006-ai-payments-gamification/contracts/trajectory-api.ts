/**
 * Career trajectory BFF contract — aligned with `ai-trajectory-contracts.docx` and
 * `apps/backend/src/contracts/trajectory.ts` (Zod source of truth for runtime validation).
 *
 * Display salary is **LPA strings** (e.g. `"35-50"`), not raw INR integers.
 * US7: ``trajectoryUpdated`` / ``trajectoryUpdateChanges`` + ``PATCH /api/trajectory/dismiss-update`` are implemented; full Pulse notification delivery remains separate from this contract file.
 */

import type { PlanSlug } from './payments-api';

// ─── Shared enums ─────────────────────────────────────────────────────────────

export type EffortLevel = 'low' | 'medium' | 'high' | 'very_high';

export type MilestoneStatus =
  | 'not_started'
  | 'in_progress'
  | 'done'
  | 'already_known'
  | 'not_relevant';

export type SkillTrajectoryStatus = 'pending' | 'acquired';

export type TrajectoryStatus = 'generating' | 'ready' | 'failed' | 'archived';

// ─── Path options (Screen G) ───────────────────────────────────────────────────

export interface TrajectoryPathOption {
  id: string;
  generationId: string;
  pathName: string;
  matchScorePct: number;
  isBestMatch: boolean;
  roiIndicator: string;
  /** Display-ready LPA range, e.g. ``35-50``. */
  salaryLpa: string;
  timelineLabel: string;
  skillGapCount: number;
  effortLevel: EffortLevel;
  isSelected: boolean;
  whyThisPath?: string;
  /** ``career_trajectories.trajectory_id`` when the path came from catalog retrieval. */
  catalogTrajectoryId?: string;
}

/** ``GET /api/trajectory/paths`` */
export interface TrajectoryPathsResponse {
  generationId: string | null;
  paths: TrajectoryPathOption[];
  status: 'generating' | 'ready' | 'failed';
}

/** ``POST /api/trajectory/paths/:pathId/select`` */
export interface SelectTrajectoryPathResponse {
  selectedPathId: string;
  trajectoryStatus: 'generating' | 'ready';
}

/** ``POST /api/trajectory/generate`` — 202 */
export interface GenerateTrajectoryResponse {
  jobId: string;
  generationId: string;
  estimatedSeconds: number;
}

// ─── Stages / milestones / skills (GET /api/trajectory) ────────────────────────

export interface TrajectorySkillRef {
  name: string;
  status: string;
}

export interface TrajectoryMilestoneCard {
  id: string;
  name: string;
  description: string;
  recommendedActions: string[];
  rationale: string;
  careerValueInr: number;
  status: string;
  completionPercent: number;
}

export interface TrajectoryStageCard {
  id: string;
  number: number;
  name: string;
  timelineLabel: string;
  milestoneCount: number;
  skills: TrajectorySkillRef[];
  milestones: TrajectoryMilestoneCard[];
}

export interface TrajectoryStatsBlock {
  totalSkills: number;
  skillsAcquired: number;
  totalMilestones: number;
  milestonesDone: number;
  estCompletionMonths: number;
}

export interface TrajectoryDetailedInsights {
  skillGaps: { name: string; criticality: string }[];
  yearByYear: { label: string; salaryLpa: string; growthPct: number }[];
}

/** Active riser trajectory payload (``GET /api/trajectory`` when path selected / milestones exist). */
export interface CareerTrajectoryActive {
  id: string;
  userId: string;
  selectedPathId: string;
  pathName: string;
  matchScorePct: number;
  roiIndicator: string;
  salaryLpa: string;
  timelineLabel: string;
  status: TrajectoryStatus;
  generatedAt: string | null;
  lastRefinedAt: string | null;
  stats: TrajectoryStatsBlock;
  skillProgress: { skill: string; acquiredPct: number; etaLabel: string }[];
  thisWeekActions: { action: string; stageName: string; stageNumber: number }[];
  thisWeekActionsRefreshOn: string;
  stages: TrajectoryStageCard[];
  /** Omitted when ``isGated`` (Discover) or when empty. */
  detailedInsights?: TrajectoryDetailedInsights;
  isGated: boolean;
  upgradeCtaText: string | null;
  trajectoryProgressPct: number;
  /** True after a significant in-place refinement (US7). */
  trajectoryUpdated: boolean;
  /** Lines for the “What changed” panel; empty when not updated. */
  trajectoryUpdateChanges: string[];
  /** Completed Lifter sessions for this Riser (FR-045b). */
  sessionsCount: number;
}

// ─── Refinement ────────────────────────────────────────────────────────────────

/** ``GET /api/trajectory/refinement-status`` */
export interface RefinementStatus {
  canRefine: boolean;
  refinementsRemaining: number;
  refinementsTotal: number;
  cooldownDays: number;
  nextRefineAt: string | null;
  isFirstRefinement: boolean;
}

/** ``POST /api/trajectory/refine`` body */
export interface RefineTrajectoryRequest {
  freeTextRequest?: string;
  timelineMonths?: number;
  stageOrder?: string[];
  skillPriorities?: { skill: string; priority: 'priority' | 'normal' }[];
  resetToOriginal?: boolean;
}

/** ``POST /api/trajectory/refine`` — 202 */
export interface RefineTrajectoryAccepted {
  jobId: string;
  estimatedSeconds: number;
  nextScreen: 'dashboard' | 'rise';
  refinementStatus: RefinementStatus;
}

/** ``POST /api/trajectory/refine`` — 200 (reset only) */
export interface RefineTrajectoryReset {
  reset: true;
  trajectoryId: string;
}

/** ``POST /api/trajectory/refine`` — 429 */
export interface RefineCooldownErrorBody {
  error: 'COOLDOWN_ACTIVE';
  nextRefineAt: string;
}

// ─── GET /api/trajectory root ──────────────────────────────────────────────────

export interface TrajectoryResponse {
  trajectory: CareerTrajectoryActive | null;
  /** Empty after the user has selected a path (options consumed for main doc view). */
  pathOptions: TrajectoryPathOption[];
  refinementStatus: RefinementStatus;
  userPlan: PlanSlug;
}

// ─── PATCH handlers ────────────────────────────────────────────────────────────

export interface PatchMilestoneBody {
  status: MilestoneStatus;
}

export interface PatchMilestoneResponse {
  id: string;
  status: MilestoneStatus;
  stageCompletionPct: number;
  trajectoryProgressPct: number;
  updatedAt: string;
}

export interface PatchSkillBody {
  stageId: string;
  skill: string;
  status: SkillTrajectoryStatus;
}

export interface PatchSkillResponse {
  stageId: string;
  skill: string;
  status: SkillTrajectoryStatus;
  updatedAt: string;
}

// ─── Legacy (Lifter) ───────────────────────────────────────────────────────────

export interface LegacyTrajectoryResponse {
  trajectory: {
    id: string;
    lifterId: string;
    impactGoal: string;
    stages: unknown[];
    generatedAt: string | null;
  } | null;
  status: TrajectoryStatus;
}

// ─── SSE: generation (``GET /api/trajectory/events``) ──────────────────────────
// Redis: ``trajectory:events:{internalUserId}``. Payloads are JSON on the wire.

export type TrajectoryGenerationSseEvent =
  | {
      type: 'queued';
      jobId: string;
      generationId: string;
      estimatedSeconds: number;
    }
  | {
      type: 'progress';
      jobId: string;
      generationId: string;
      message: string;
      pct: number;
    }
  | {
      type: 'retrying';
      jobId: string;
      generationId: string;
      message: string;
    }
  | {
      type: 'paths_ready';
      jobId: string;
      generationId: string;
      paths: TrajectoryPathOption[];
    }
  | {
      type: 'complete';
      jobId: string;
      generationId: string;
      trajectoryId: string;
    }
  | {
      type: 'failed';
      jobId: string;
      generationId: string;
      errorCode: string;
      retryable: boolean;
    }
  | {
      type: 'escalated';
      jobId: string;
      generationId: string;
      message: string;
    };

// ─── SSE: updates (``GET /api/trajectory/updates``) ───────────────────────────
// Redis: ``trajectory:updates:{internalUserId}``.

export type TrajectoryUpdatesSseEvent =
  | {
      type: 'milestone_updated';
      milestoneId: string;
      stageId: string;
      status: MilestoneStatus;
      stageCompletionPct: number;
      trajectoryProgressPct: number;
    }
  | {
      type: 'skill_updated';
      stageId: string;
      skill: string;
      status: SkillTrajectoryStatus;
    }
  | {
      type: 'stats_updated';
      stats: TrajectoryStatsBlock;
    };
