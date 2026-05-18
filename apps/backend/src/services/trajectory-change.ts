import type {
  AiMilestonesPayload,
  AiStageRow,
  TrajectorySnapshotV1,
} from './trajectory-snapshot';

function norm(s: string): string {
  return s.trim().toLowerCase();
}

function sortedMultisetKeys(items: string[]): string {
  return [...items].map(norm).filter(Boolean).sort().join('\u001f');
}

function skillGapSignature(cache: Record<string, unknown>): string {
  const g = cache['skillGaps'];
  if (!Array.isArray(g)) return '';
  const names = g
    .map((x) =>
      x && typeof x === 'object' && 'name' in x
        ? String((x as { name: unknown }).name)
        : '',
    )
    .filter((s) => s.trim());
  return sortedMultisetKeys(names);
}

function findOldStage(
  snap: TrajectorySnapshotV1,
  st: AiStageRow,
): TrajectorySnapshotV1['stages'][0] | undefined {
  return (
    snap.stages.find((s) => s.stageNumber === st.number) ??
    snap.stages.find((s) => norm(s.name) === norm(st.name))
  );
}

/**
 * Classifies an in-place refinement result vs the pre-refine snapshot.
 * Same milestone & skill sets per stage with only label/timeline text moves under 4 weeks
 * are treated as minor (no indicator) at stage level; timeline label-only edits are minor.
 */
export function classifyRefinementAgainstSnapshot(
  before: TrajectorySnapshotV1,
  after: AiMilestonesPayload,
): { significant: boolean; changes: string[] } {
  const changes: string[] = [];
  const oldStages = before.stages;
  const newStages = after.stages ?? [];

  if (newStages.length !== oldStages.length) {
    changes.push('Your roadmap stages were restructured.');
  }

  const oldGaps = skillGapSignature(
    (before.trajectoryRow.details_cache ?? {}) as Record<string, unknown>,
  );
  const newGaps = skillGapSignature(
    (after.detailsCache ?? {}) as Record<string, unknown>,
  );
  if (oldGaps !== newGaps) {
    changes.push('Skill gap insights were updated.');
  }

  for (const st of newStages) {
    const oldSt = findOldStage(before, st);
    if (!oldSt) {
      if (st.name.trim()) {
        changes.push(`New stage added: ${st.name.trim()}.`);
      }
      continue;
    }

    const oldMilestones = sortedMultisetKeys(
      oldSt.milestones.map((m) => m.name),
    );
    const newMilestones = sortedMultisetKeys(st.milestones.map((m) => m.name));
    if (oldMilestones !== newMilestones) {
      changes.push(`Milestones were updated in "${st.name.trim()}".`);
    }

    const oldSkills = sortedMultisetKeys(oldSt.skills.map((s) => s.skillName));
    const newSkills = sortedMultisetKeys(st.skills.map((s) => s.name));
    if (oldSkills !== newSkills) {
      changes.push(`Skills were adjusted in "${st.name.trim()}".`);
    }
  }

  if (changes.length > 0) {
    return { significant: true, changes: [...new Set(changes)] };
  }

  let anyTimelineDiff = false;
  for (const st of newStages) {
    const oldSt = findOldStage(before, st);
    if (!oldSt) {
      return {
        significant: true,
        changes: ['Your roadmap stages were restructured.'],
      };
    }
    if (norm(oldSt.timelineLabel) !== norm(st.timelineLabel)) {
      anyTimelineDiff = true;
    }
  }

  if (anyTimelineDiff) {
    return { significant: false, changes: [] };
  }

  return { significant: false, changes: [] };
}
