export function stageCompletionPct(
  milestones: { status: string; completionPercent: number }[]
): number {
  if (milestones.length === 0) return 0;
  let sum = 0;
  for (const m of milestones) {
    if (m.status === 'done' || m.status === 'already_known' || m.status === 'not_relevant') sum += 100;
    else sum += Math.min(100, Math.max(0, m.completionPercent));
  }
  return Math.min(100, Math.round(sum / milestones.length));
}

export function trajectoryProgressPct(stages: { milestoneCompletion: number }[]): number {
  if (stages.length === 0) return 0;
  const sum = stages.reduce((a, s) => a + s.milestoneCompletion, 0);
  return Math.min(100, Math.round(sum / stages.length));
}

export function aggregateTrajectoryStats(input: {
  milestones: { status: string }[];
  skills: { status: string }[];
  estCompletionMonths?: number;
}): {
  totalSkills: number;
  skillsAcquired: number;
  totalMilestones: number;
  milestonesDone: number;
  estCompletionMonths: number;
} {
  const milestonesDone = input.milestones.filter(
    (m) => m.status === 'done' || m.status === 'already_known' || m.status === 'not_relevant',
  ).length;
  const skillsAcquired = input.skills.filter((s) => s.status === 'acquired').length;
  return {
    totalSkills: input.skills.length,
    skillsAcquired,
    totalMilestones: input.milestones.length,
    milestonesDone,
    estCompletionMonths: input.estCompletionMonths ?? 24,
  };
}
