import { describe, expect, it } from 'vitest';
import {
  attachProgressFromSnapshotToAiPayload,
  milestoneStatusMapFromSnapshot,
  type AiMilestonesPayload,
  type TrajectorySnapshotV1,
} from '../../services/trajectory-snapshot';

describe('trajectory-snapshot merge', () => {
  const snap: TrajectorySnapshotV1 = {
    version: 1,
    capturedAt: '2026-01-01T00:00:00Z',
    trajectoryRow: {
      status: 'ready',
      generation_id: 'g1',
      selected_path_id: 'p1',
      path_name: 'EM',
      match_score_pct: 90,
      roi_indicator: '2x',
      salary_lpa: '35-50',
      timeline_label: '2y',
      details_cache: {},
      this_week_actions: null,
      this_week_actions_refresh_on: null,
      generated_at: null,
      last_refined_at: null,
      refinement_count: 0,
      is_first_refinement_used: false,
      trajectory_updated: false,
      trajectory_update_changes: null,
      sessions_count: 0,
    },
    stages: [
      {
        stageNumber: 1,
        name: 'Foundation',
        timelineLabel: '0-6 mo',
        milestoneCount: 1,
        milestones: [
          {
            milestoneOrder: 1,
            name: 'Lead a project',
            description: 'd',
            recommendedActions: [],
            rationale: 'r',
            careerValueInr: 100,
            status: 'done',
            completionPercent: 100,
          },
        ],
        skills: [{ skillName: 'React', status: 'acquired' }],
      },
    ],
  };

  it('builds milestone key map from snapshot', () => {
    const m = milestoneStatusMapFromSnapshot(snap);
    expect(m.get('foundation::lead a project')?.status).toBe('done');
  });

  it('attachProgressFromSnapshotToAiPayload sets _prev fields on AI rows', () => {
    const payload: AiMilestonesPayload = {
      stages: [
        {
          number: 1,
          name: 'Foundation',
          timelineLabel: '0-6 mo',
          milestones: [
            {
              sortOrder: 1,
              name: 'Lead a project',
              description: 'd',
              rationale: 'r',
              recommendedActions: [],
              careerValueInr: 100,
            },
          ],
          skills: [{ name: 'React' }],
        },
      ],
      detailsCache: {},
    };
    attachProgressFromSnapshotToAiPayload(payload, snap);
    const m0 = payload.stages[0]!
      .milestones[0] as (typeof payload.stages)[0]['milestones'][0] & {
      _prevStatus?: string;
      _prevCompletionPercent?: number;
    };
    expect(m0._prevStatus).toBe('done');
    expect(m0._prevCompletionPercent).toBe(100);
    const sk0 = payload.stages[0]!.skills[0] as {
      name: string;
      _prevSkillStatus?: string;
    };
    expect(sk0._prevSkillStatus).toBe('acquired');
  });
});
