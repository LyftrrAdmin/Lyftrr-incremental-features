import type { RealityCheck } from '../contracts/trajectory';

const PLACEHOLDER_NEAREST = new Set([
  'your next role',
  'a nearer role on this track',
  // Backend fallback (AI service's aspiration_realism.py) when no nearer-term
  // step survives taxonomy/catalog checks. Must stay listed here -- this is
  // a SEPARATE copy of this same guard from
  // apps/frontend/src/lib/reality-check-targets.ts's PLACEHOLDER_NEAREST,
  // and this one runs first (withHydratedNearerGoal below hydrates
  // suggestedNearTermTargets server-side before the payload ever reaches the
  // frontend). Without "n/a" here too, this function returns a suggestion
  // object with title "N/A", and the frontend's own nearerGoalSuggestion()
  // then short-circuits on `suggestedNearTermTargets[0]` being non-empty
  // before it ever reaches its own (already-correct) "n/a" check -- "Nearer
  // Goal, Faster" stayed enabled with "Target N/A" even after that frontend
  // fix. Confirmed live on "data scientist -> ai engineer in 6 months".
  'n/a',
]);

export type NearerGoalSuggestion = RealityCheck['suggestedNearTermTargets'][number];

export function isUncommittedTrajectory(
  existing: { selected_path_id?: string | null } | null | undefined,
): boolean {
  return !existing?.selected_path_id;
}

function targetRoleFromGoalSummary(goalSummary: string): string {
  const arrow = goalSummary.split('→')[1] ?? goalSummary.split('->')[1] ?? '';
  return arrow.replace(/\s+in\s+\S[\s\S]*$/i, '').trim();
}

function timelineFromNearestCaption(caption: string): string {
  const match = caption.match(/achievable in\s+(.+?)\s+from your current level/i);
  return match?.[1]?.trim() || '2 years';
}

export function nearerGoalSuggestion(
  payload: Pick<
    RealityCheck,
    | 'realisticNearestStep'
    | 'realisticNearestStepCaption'
    | 'suggestedNearTermTargets'
    | 'goalSummary'
  >,
): NearerGoalSuggestion | null {
  const existing = payload.suggestedNearTermTargets[0];
  if (existing?.title.trim()) return existing;

  const step = payload.realisticNearestStep.trim();
  if (!step || PLACEHOLDER_NEAREST.has(step.toLowerCase())) return null;

  const target = targetRoleFromGoalSummary(payload.goalSummary);
  if (target && target.toLowerCase() === step.toLowerCase()) return null;

  return {
    title: step,
    timelineLabel: timelineFromNearestCaption(payload.realisticNearestStepCaption),
    catalogTrajectoryId: null,
    rationale: 'Realistic nearest step from your current level',
  };
}

export function withHydratedNearerGoal(payload: RealityCheck): RealityCheck {
  if (payload.suggestedNearTermTargets.length > 0) return payload;
  const suggestion = nearerGoalSuggestion(payload);
  if (!suggestion) return payload;
  return { ...payload, suggestedNearTermTargets: [suggestion] };
}
