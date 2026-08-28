import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type RoadmapStageStatus = 'completed' | 'active' | 'pending';
export type RoadmapMilestoneStatus = 'not_started' | 'in_progress' | 'review_pending' | 'done';

export interface RoadmapMilestone {
  id: string;
  name: string;
  completionCriteria: string;
  status: RoadmapMilestoneStatus;
  completionPercent: number;
  careerValueInr: number;
  completedAt: string | null;
}

export interface RoadmapStageBlocker {
  blocker: string;
  severity: string;
  whyItHappens: string;
  howToOvercome: string;
}

export interface RoadmapStage {
  id: string;
  number: number;
  name: string;
  timelineLabel: string;
  status: RoadmapStageStatus;
  stageCompletionPct: number;
  milestones: RoadmapMilestone[];
  skillGaps: {
    have: { name: string }[];
    need: { name: string }[];
  };
  blockers: RoadmapStageBlocker[];
}

export interface RoadmapData {
  pathName: string;
  generatedAt: string | null;
  isGated: boolean;
  summary: {
    totalValueUnlockedInr: number;
    thisMonthInr: number;
    milestonesComplete: number;
    milestonesTotal: number;
    currentStageNumber: number;
    currentStageName: string;
    progressPct: number;
    timeToNextStageLabel: string;
  };
  stages: RoadmapStage[];
}

export async function fetchRoadmap(signal?: AbortSignal): Promise<RoadmapData> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/roadmap`, {
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (res.status === 404) throw new Error('no_trajectory');
  if (!res.ok) throw new Error(`roadmap_${res.status}`);
  return res.json() as Promise<RoadmapData>;
}

export function formatRoadmapDate(iso: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(new Date(iso));
}

export interface MilestoneCompletionEvidence {
  evidenceLink?: string;
  evidenceNote?: string;
  skillRatings?: { skillName: string; rating: number }[];
}

export interface MilestonePatchResult {
  id: string;
  status: RoadmapMilestoneStatus;
  stageCompletionPct: number;
  trajectoryProgressPct: number;
  /** True only when this specific update was the one that finished the stage. */
  stageCompleted: boolean;
  updatedAt: string;
}

/** Set a milestone's status (triggers backend Type-1 progress recalc). */
export async function patchMilestoneStatus(
  id: string,
  status: RoadmapMilestoneStatus,
  evidence?: MilestoneCompletionEvidence,
): Promise<MilestonePatchResult> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/trajectory/milestones/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, ...evidence }),
    },
  );
  if (!res.ok) throw new Error(`milestone_patch_${res.status}`);
  return res.json() as Promise<MilestonePatchResult>;
}

/** Move a skill between need (pending) and have (acquired) for a stage. */
export async function patchSkillStatus(
  stageId: string,
  skill: string,
  status: 'pending' | 'acquired',
): Promise<void> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/skills`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stageId, skill, status }),
  });
  if (!res.ok) throw new Error(`skill_patch_${res.status}`);
}
