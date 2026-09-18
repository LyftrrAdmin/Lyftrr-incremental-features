import type { RealityCheck, RealityCheckSuggestedTarget } from '@/lib/trajectory-paths';

const PLACEHOLDER_NEAREST = new Set([
  'your next role',
  'a nearer role on this track',
  // Backend fallback (trajectory_reflexion.py's apply_reflexion) when no
  // nearer-term step survives taxonomy/catalog checks nor 3 web-search
  // retries. Must stay listed here so this reads as "no suggestion" rather
  // than a literal role title -- otherwise "Nearer Goal, Faster" would
  // incorrectly re-enable with title "N/A".
  'n/a',
]);

function targetRoleFromGoalSummary(goalSummary: string): string {
  const arrow = goalSummary.split('→')[1] ?? goalSummary.split('->')[1] ?? '';
  return arrow.replace(/\s+in\s+\S[\s\S]*$/i, '').trim();
}

function timelineFromNearestCaption(caption: string): string {
  const match = caption.match(/achievable in\s+(.+?)\s+from your current level/i);
  return match?.[1]?.trim() || '2 years';
}

export function nearerGoalSuggestion(
  realityCheck: RealityCheck,
): RealityCheckSuggestedTarget | null {
  const existing = realityCheck.suggestedNearTermTargets[0];
  if (existing?.title.trim()) return existing;

  const step = realityCheck.realisticNearestStep.trim();
  if (!step || PLACEHOLDER_NEAREST.has(step.toLowerCase())) return null;

  const target = targetRoleFromGoalSummary(realityCheck.goalSummary);
  if (target && target.toLowerCase() === step.toLowerCase()) return null;

  return {
    title: step,
    timelineLabel: timelineFromNearestCaption(realityCheck.realisticNearestStepCaption),
    catalogTrajectoryId: null,
    rationale: 'Realistic nearest step from your current level',
  };
}
