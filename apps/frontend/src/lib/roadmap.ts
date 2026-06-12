import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type RoadmapStageStatus = 'completed' | 'active' | 'pending';
export type RoadmapMilestoneStatus = 'not_started' | 'in_progress' | 'done';

export interface RoadmapMilestone {
  id: string;
  name: string;
  completionCriteria: string;
  status: RoadmapMilestoneStatus;
  completionPercent: number;
  careerValueInr: number;
  completedAt: string | null;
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
