import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import {
  fetchRoadmap,
  formatRoadmapDate,
  patchMilestoneStatus,
  type MilestonePatchResult,
  type RoadmapData,
  type RoadmapMilestone,
  type RoadmapStage,
} from '@/lib/roadmap';

export type { MilestonePatchResult, RoadmapData, RoadmapMilestone, RoadmapStage };
export { fetchRoadmap, formatRoadmapDate, patchMilestoneStatus };

export interface TrajectoryThisWeekAction {
  action: string;
  stageName: string;
  stageNumber: number;
}

export interface TrajectorySkillProgress {
  skill: string;
  acquiredPct: number;
  etaLabel: string;
}

export interface TrajectoryYearByYear {
  label: string;
  salaryLpa: string | number;
  growthPct: number;
}

export type TrajectoryActivityStatus = 'not_started' | 'in_progress' | 'done';

export interface TrajectoryActivity {
  id: string;
  action: string;
  skillKey: string;
  status: TrajectoryActivityStatus;
  activityOrder: number;
}

export interface TrajectoryMilestoneDetail {
  id: string;
  name: string;
  description: string;
  recommendedActions: string[];
  rationale: string;
  careerValueInr: number;
  status: string;
  completionPercent: number;
  activities: TrajectoryActivity[];
}

export interface TrajectoryStageDetail {
  id: string;
  number: number;
  name: string;
  timelineLabel: string;
  milestoneCount: number;
  skills: { name: string; status: string }[];
  milestones: TrajectoryMilestoneDetail[];
}

export interface TrajectoryPayload {
  id: string;
  pathName: string;
  timelineLabel: string;
  salaryLpa: string;
  generatedAt: string | null;
  stats: {
    totalSkills: number;
    skillsAcquired: number;
    totalMilestones: number;
    milestonesDone: number;
    estCompletionMonths: number;
  };
  skillProgress: TrajectorySkillProgress[];
  thisWeekActions: TrajectoryThisWeekAction[];
  stages: TrajectoryStageDetail[];
  detailedInsights?: {
    skillGaps: { name: string; criticality: string }[];
    yearByYear: TrajectoryYearByYear[];
  };
  isGated: boolean;
  trajectoryProgressPct: number;
}

export interface TrajectoryResponse {
  trajectory: TrajectoryPayload | null;
  userPlan: string;
}

export interface RefinementStatus {
  canRefine: boolean;
  refinementsRemaining: number;
  refinementsTotal: number;
  cooldownDays: number;
  nextRefineAt: string | null;
  isFirstRefinement: boolean;
}

export interface RefineTrajectoryBody {
  freeTextRequest?: string;
  timelineMonths?: number;
  weeklyHours?: number;
  stageOrder?: string[];
  resetToOriginal?: boolean;
}

export async function fetchTrajectory(signal?: AbortSignal): Promise<TrajectoryResponse> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (!res.ok) throw new Error(`trajectory_${res.status}`);
  return res.json() as Promise<TrajectoryResponse>;
}

export async function fetchRefinementStatus(signal?: AbortSignal): Promise<RefinementStatus> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/refinement-status`, {
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (!res.ok) throw new Error(`refinement_status_${res.status}`);
  return res.json() as Promise<RefinementStatus>;
}

export async function postRefineTrajectory(body: RefineTrajectoryBody): Promise<{
  jobId?: string;
  reset?: boolean;
  estimatedSeconds?: number;
}> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/refine`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? 'forbidden');
  }
  if (res.status === 429) {
    const j = (await res.json().catch(() => ({}))) as { nextRefineAt?: string };
    throw new Error(j.nextRefineAt ? `cooldown:${j.nextRefineAt}` : 'COOLDOWN_ACTIVE');
  }
  if (res.status === 409) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? 'conflict');
  }
  if (!res.ok) throw new Error(`refine_${res.status}`);
  return res.json() as Promise<{ jobId?: string; reset?: boolean; estimatedSeconds?: number }>;
}

/** Set one activity's status (triggers backend proficiency + milestone % rollup). */
export async function patchTrajectoryActivity(
  id: string,
  status: TrajectoryActivityStatus,
): Promise<void> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/trajectory/activities/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    },
  );
  if (!res.ok) throw new Error(`activity_patch_${res.status}`);
}

export function roadmapStageUiStatus(
  status: RoadmapStage['status'],
): 'in_progress' | 'upcoming' | 'locked' | 'completed' {
  if (status === 'active') return 'in_progress';
  if (status === 'completed') return 'completed';
  return 'upcoming';
}

export function roadmapStageStatusLabel(stage: RoadmapStage): string {
  if (stage.status === 'completed') return 'Completed';
  if (stage.status === 'active') return `In progress (${stage.stageCompletionPct}%)`;
  return 'Upcoming';
}

export function nextIncompleteMilestone(stages: RoadmapStage[]): RoadmapMilestone | null {
  const active = stages.find((s) => s.status === 'active') ?? stages[0];
  if (!active) return null;
  return active.milestones.find((m) => m.status !== 'done') ?? null;
}
