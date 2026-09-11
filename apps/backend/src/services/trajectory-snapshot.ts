/**
 * Versioned snapshot for POST /api/trajectory/refine reset and for merging
 * milestone/skill progress after an in-place AI refinement.
 */

export const TRAJECTORY_SNAPSHOT_VERSION = 1 as const;

export type SnapshotMilestone = {
  milestoneOrder: number;
  name: string;
  description: string | null;
  recommendedActions: string[];
  rationale: string;
  careerValueInr: number;
  status: string;
  completionPercent: number;
};

export type SnapshotSkill = {
  skillName: string;
  status: string;
  skillKey?: string | null;
};

export type SnapshotStage = {
  stageNumber: number;
  name: string;
  timelineLabel: string;
  milestoneCount: number;
  milestones: SnapshotMilestone[];
  skills: SnapshotSkill[];
};

/** Stored on ``career_trajectories.previous_snapshot`` and on refine job payload. */
export type TrajectorySnapshotV1 = {
  version: typeof TRAJECTORY_SNAPSHOT_VERSION;
  capturedAt: string;
  trajectoryRow: {
    status: string;
    generation_id: string | null;
    selected_path_id: string | null;
    path_name: string | null;
    match_score_pct: number | null;
    roi_indicator: string | null;
    salary_lpa: string | null;
    timeline_label: string | null;
    details_cache: Record<string, unknown> | null;
    this_week_actions: Array<{
      action: string;
      stageName: string;
      stageNumber: number;
    }> | null;
    this_week_actions_refresh_on: string | null;
    generated_at: string | null;
    last_refined_at: string | null;
    refinement_count: number;
    is_first_refinement_used: boolean;
    trajectory_updated: boolean;
    trajectory_update_changes?: string[] | null;
    sessions_count?: number;
  };
  stages: SnapshotStage[];
};

export function parsePreviousSnapshot(
  raw: unknown,
): TrajectorySnapshotV1 | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o['version'] !== TRAJECTORY_SNAPSHOT_VERSION) return null;
  if (!Array.isArray(o['stages'])) return null;
  if (!o['trajectoryRow'] || typeof o['trajectoryRow'] !== 'object')
    return null;
  return raw as TrajectorySnapshotV1;
}

/** Key: lowercased stage name + "::" + lowercased milestone name */
export function milestoneStatusMapFromSnapshot(
  snap: TrajectorySnapshotV1,
): Map<string, Pick<SnapshotMilestone, 'status' | 'completionPercent'>> {
  const m = new Map<
    string,
    Pick<SnapshotMilestone, 'status' | 'completionPercent'>
  >();
  for (const st of snap.stages) {
    const stageKey = st.name.trim().toLowerCase();
    for (const ms of st.milestones) {
      const mk = `${stageKey}::${ms.name.trim().toLowerCase()}`;
      m.set(mk, { status: ms.status, completionPercent: ms.completionPercent });
    }
  }
  return m;
}

export function skillStatusMapFromSnapshot(
  snap: TrajectorySnapshotV1,
): Map<string, string> {
  const m = new Map<string, string>();
  for (const st of snap.stages) {
    const stageKey = st.name.trim().toLowerCase();
    for (const sk of st.skills) {
      const skKey = `${stageKey}::${sk.skillName.trim().toLowerCase()}`;
      m.set(skKey, sk.status);
    }
  }
  return m;
}

export type AiTaggedActivity = {
  action: string;
  skillKey: string;
  needsReview?: boolean;
  /**
   * Indented, read-only lines naming what the action covers. The AI service
   * serialises these as `[{ text }]` (its Pydantic `ActionDetail`), but a
   * plain `string[]` is accepted too — see `coerceActionDetails`.
   */
  details?: Array<string | { text?: string }>;
  /** One line stating what the Riser walks away with. Read-only. */
  gain?: string | null;
};

export type AiSkillToDevelop = {
  skillKey: string;
  proficiencyTarget?: 'entry' | 'intermediate' | 'advanced' | string;
};

export type AiMilestoneRow = {
  sortOrder: number;
  name: string;
  description: string;
  rationale: string;
  recommendedActions: string[];
  careerValueInr: number;
  taggedActivities?: AiTaggedActivity[];
  skillsToDevelop?: AiSkillToDevelop[];
};

export type AiStageBlocker = {
  blocker: string;
  severity: string;
  whyItHappens: string;
  howToOvercome: string;
};

export type AiStageRow = {
  number: number;
  name: string;
  timelineLabel: string;
  milestones: AiMilestoneRow[];
  skills: { name: string; skillKey?: string }[];
  blockers?: AiStageBlocker[];
  /** Real `trajectory_stages.id` — backend-internal only, never sent to the
   * AI service. Used to identify a stage by identity instead of by name, so
   * renaming an existing stage doesn't get misread as deleting one stage and
   * adding a brand-new one. */
  dbId?: string;
};

export type AiMilestonesPayload = {
  stages: AiStageRow[];
  detailsCache: Record<string, unknown>;
};

/**
 * Mutates payload stages in place: attaches ``_prevStatus`` / ``_prevCompletionPercent``
 * / ``_prevSkillStatus`` when a pre-refine snapshot matches by stage + name.
 */
export function attachProgressFromSnapshotToAiPayload(
  payload: AiMilestonesPayload,
  snap: TrajectorySnapshotV1,
): void {
  const byMilestone = milestoneStatusMapFromSnapshot(snap);
  const bySkill = skillStatusMapFromSnapshot(snap);
  for (const st of payload.stages) {
    const stageKey = st.name.trim().toLowerCase();
    for (const m of st.milestones) {
      const mk = `${stageKey}::${m.name.trim().toLowerCase()}`;
      const prev = byMilestone.get(mk);
      if (!prev) continue;
      const row = m as AiMilestoneRow & {
        _prevStatus?: string;
        _prevCompletionPercent?: number;
      };
      row._prevStatus = prev.status;
      row._prevCompletionPercent = prev.completionPercent;
    }
    for (const sk of st.skills) {
      const skKey = `${stageKey}::${sk.name.trim().toLowerCase()}`;
      const prev = bySkill.get(skKey);
      if (!prev) continue;
      const srow = sk as { name: string; _prevSkillStatus?: string };
      srow._prevSkillStatus = prev;
    }
  }
}
