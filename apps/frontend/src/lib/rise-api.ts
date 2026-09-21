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
  /**
   * Indented, read-only lines naming what this action covers. Optional so a
   * legacy milestone (rows written before migration 0074) still parses; the
   * backend defaults it to `[]`. Never checkable and never counted toward
   * completion.
   */
  details?: string[];
  /** One line stating what the Riser walks away with. Read-only. */
  gain?: string | null;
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
  skills: { name: string; status: string; acquiredPct: number }[];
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
    /** Riser's real committed weekly-hours pace — null until explicitly set
     * via a refine that included weeklyHours (edit-roadmap's Weekly Effort
     * control). Never a fabricated default. */
    weeklyHoursCommitment: number | null;
  };
  skillProgress: TrajectorySkillProgress[];
  thisWeekActions: TrajectoryThisWeekAction[];
  thisWeekActionsRefreshOn: string;
  /** True only when the last weekly background refresh actually failed —
   * never true just because the Riser finished this week's missions early. */
  thisWeekActionsCanRegenerate: boolean;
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
  /** When true, ignore the counts below and render "Unlimited" (Accelerate). */
  isUnlimited: boolean;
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
  stages?: { id: string; name: string }[];
  resetToOriginal?: boolean;
}

export async function postTrajectoryPacing(body: {
  weeklyHours: number;
  learningBudgetBand?: '2-5K' | '5-10K' | '10-20K' | 'flexible';
}): Promise<void> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/pacing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (!res.ok) throw new Error(`pacing_${res.status}`);
}

export async function fetchTrajectory(signal?: AbortSignal): Promise<TrajectoryResponse> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (!res.ok) throw new Error(`trajectory_${res.status}`);
  return res.json() as Promise<TrajectoryResponse>;
}

export interface RetryTrajectoryResponse {
  jobId: string;
  generationId: string;
  estimatedSeconds: number;
}

/**
 * Re-runs whichever generation phase (paths or milestones) most recently
 * failed — used instead of a full page reload. The backend decides
 * retryability: a `not_retryable` error means the failure wasn't apps/AI
 * being slow/unavailable but a real bug, so retrying it wouldn't help.
 */
export async function postTrajectoryRetry(signal?: AbortSignal): Promise<RetryTrajectoryResponse> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/retry`, {
    method: 'POST',
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (res.status === 404) throw new Error('no_trajectory');
  if (res.status === 409) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'generation_in_progress');
  }
  if (!res.ok) throw new Error(`trajectory_retry_${res.status}`);
  return res.json() as Promise<RetryTrajectoryResponse>;
}

/**
 * Manually retries a failed weekly focus refresh. Backend re-checks
 * eligibility itself (only allowed when the last automatic attempt actually
 * failed) — this call can still come back `not_eligible` if that state
 * changed concurrently (e.g. another tab already retried successfully).
 * The AI call this triggers can legitimately take over a minute.
 */
export async function regenerateThisWeekActions(
  signal?: AbortSignal,
): Promise<{ thisWeekActions: TrajectoryThisWeekAction[] }> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/trajectory/this-week-actions/regenerate`,
    { method: 'POST', signal },
  );
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (res.status === 400) throw new Error('not_eligible');
  if (res.status === 502) throw new Error('ai_unavailable');
  if (!res.ok) throw new Error(`this_week_actions_regenerate_${res.status}`);
  return res.json() as Promise<{ thisWeekActions: TrajectoryThisWeekAction[] }>;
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

export interface RefinementPreviewStageSummary {
  name: string;
  milestoneCount: number;
  isNew: boolean;
}

export interface RefinementPreviewSummary {
  significant: boolean;
  changes: string[];
  stages: RefinementPreviewStageSummary[];
}

export type RefinementPreviewStatus =
  | { status: 'pending' }
  | { status: 'ready'; previewId: string; summary: RefinementPreviewSummary; expiresAt: string }
  | { status: 'expired' }
  | { status: 'failed' };

async function throwOnRefineError(res: Response): Promise<never> {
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
  throw new Error(`refine_${res.status}`);
}

export async function postRefinePreview(
  body: RefineTrajectoryBody,
): Promise<{ previewId: string; estimatedSeconds: number }> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/refine/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) return throwOnRefineError(res);
  return res.json() as Promise<{ previewId: string; estimatedSeconds: number }>;
}

export async function fetchRefinePreviewStatus(
  previewId: string,
  signal?: AbortSignal,
): Promise<RefinementPreviewStatus> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/trajectory/refine/preview/${encodeURIComponent(previewId)}`,
    { signal },
  );
  if (res.status === 404) throw new Error('preview_not_found');
  if (!res.ok) throw new Error(`refine_preview_status_${res.status}`);
  return res.json() as Promise<RefinementPreviewStatus>;
}

export async function postCommitRefinePreview(previewId: string): Promise<{ trajectoryId: string }> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/refine/commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ previewId }),
  });
  if (res.status === 410) throw new Error('preview_expired');
  if (res.status === 404) throw new Error('preview_not_found');
  if (!res.ok) return throwOnRefineError(res);
  return res.json() as Promise<{ trajectoryId: string }>;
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

export function formatThisWeekRefreshLabel(iso: string): string {
  const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'long' }).format(new Date(iso));
  return `Refreshes on ${weekday}`;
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
