import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export interface LegacyMilestone {
  id: string;
  name: string;
  description: string;
  rationale: string;
  completionPercent: number;
  achievedAt: string | null;
}

export interface LegacyStage {
  id: string;
  name: string;
  timelineLabel: string;
  milestones: LegacyMilestone[];
}

export interface LegacyTrajectory {
  id: string;
  lifterId: string;
  impactGoal: string;
  stages: LegacyStage[];
  generatedAt: string | null;
}

export interface LegacyTrajectoryResponse {
  trajectory: LegacyTrajectory | null;
  status: 'generating' | 'ready' | 'failed' | 'archived';
}

/** Overall progress — average completion across every milestone in every stage.
 * 0 when there are no milestones yet (still generating). */
export function legacyOverallProgress(trajectory: LegacyTrajectory | null): number {
  if (!trajectory) return 0;
  const milestones = trajectory.stages.flatMap((s) => s.milestones);
  if (milestones.length === 0) return 0;
  const sum = milestones.reduce((acc, m) => acc + m.completionPercent, 0);
  return Math.round(sum / milestones.length);
}

export async function fetchLegacyTrajectory(signal?: AbortSignal): Promise<LegacyTrajectoryResponse> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/legacy`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('lifter_only');
  if (!res.ok) throw new Error(`legacy_trajectory_${res.status}`);
  return res.json() as Promise<LegacyTrajectoryResponse>;
}

/** Updates only the Lifter-owned impact_goal free-text field. 404 if the AI
 * worker hasn't generated a trajectory yet (created after the first completed
 * session) — stages/milestones are AI-generated and not editable here. */
export async function updateLegacyImpactGoal(
  impactGoal: string,
  signal?: AbortSignal,
): Promise<LegacyTrajectoryResponse> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/legacy`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ impact_goal: impactGoal }),
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('lifter_only');
  if (res.status === 404) throw new Error('legacy_trajectory_not_found');
  if (res.status === 400) throw new Error('invalid_body');
  if (!res.ok) throw new Error(`legacy_trajectory_${res.status}`);
  return res.json() as Promise<LegacyTrajectoryResponse>;
}
