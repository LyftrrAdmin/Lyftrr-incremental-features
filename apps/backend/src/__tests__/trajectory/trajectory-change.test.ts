import { describe, expect, it } from 'vitest';
import { classifyRefinementAgainstSnapshot } from '../../services/trajectory-change';
import type {
  AiMilestonesPayload,
  TrajectorySnapshotV1,
} from '../../services/trajectory-snapshot';

function snap(): TrajectorySnapshotV1 {
  return {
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
      details_cache: { skillGaps: [{ name: 'A', criticality: 'high' }] },
      this_week_actions: null,
      this_week_actions_refresh_on: null,
      generated_at: null,
      last_refined_at: null,
      refinement_count: 0,
      is_first_refinement_used: false,
      trajectory_updated: false,
    },
    stages: [
      {
        stageNumber: 1,
        name: 'Foundation',
        timelineLabel: '0-6 mo',
        milestoneCount: 2,
        milestones: [
          {
            milestoneOrder: 1,
            name: 'M1',
            description: 'd',
            recommendedActions: [],
            rationale: 'r',
            careerValueInr: 100,
            status: 'not_started',
            completionPercent: 0,
          },
          {
            milestoneOrder: 2,
            name: 'M2',
            description: 'd',
            recommendedActions: [],
            rationale: 'r',
            careerValueInr: 100,
            status: 'not_started',
            completionPercent: 0,
          },
        ],
        skills: [{ skillName: 'S1', status: 'pending' }],
      },
    ],
  };
}

function payloadFromSnap(
  s: TrajectorySnapshotV1,
  mutate?: (p: AiMilestonesPayload) => void,
): AiMilestonesPayload {
  const p: AiMilestonesPayload = {
    stages: s.stages.map((st) => ({
      number: st.stageNumber,
      name: st.name,
      timelineLabel: st.timelineLabel,
      milestones: st.milestones.map((m, i) => ({
        sortOrder: i + 1,
        name: m.name,
        description: m.description ?? '',
        rationale: m.rationale,
        recommendedActions: m.recommendedActions,
        careerValueInr: m.careerValueInr,
      })),
      skills: st.skills.map((sk) => ({ name: sk.skillName })),
    })),
    detailsCache: {
      ...(s.trajectoryRow.details_cache as Record<string, unknown>),
    },
  };
  mutate?.(p);
  return p;
}

describe('classifyRefinementAgainstSnapshot', () => {
  it('is minor when only milestone order changes within a stage', () => {
    const before = snap();
    const after = payloadFromSnap(before, (p) => {
      const m = p.stages[0]!.milestones;
      const a = m[0]!;
      const b = m[1]!;
      m[0] = b;
      m[1] = a;
      m[0]!.sortOrder = 1;
      m[1]!.sortOrder = 2;
    });
    const out = classifyRefinementAgainstSnapshot(before, after);
    expect(out.significant).toBe(false);
    expect(out.changes).toEqual([]);
  });

  it('is significant when a milestone is added', () => {
    const before = snap();
    const after = payloadFromSnap(before, (p) => {
      p.stages[0]!.milestones.push({
        sortOrder: 3,
        name: 'M3',
        description: 'd',
        rationale: 'r',
        recommendedActions: [],
        careerValueInr: 1,
      });
    });
    const out = classifyRefinementAgainstSnapshot(before, after);
    expect(out.significant).toBe(true);
    expect(out.changes.some((c) => c.includes('Milestones'))).toBe(true);
  });

  it('is minor when only timeline labels change', () => {
    const before = snap();
    const after = payloadFromSnap(before, (p) => {
      p.stages[0]!.timelineLabel = '1-7 mo';
    });
    const out = classifyRefinementAgainstSnapshot(before, after);
    expect(out.significant).toBe(false);
  });

  it('is significant when skill gaps change', () => {
    const before = snap();
    const after = payloadFromSnap(before, (p) => {
      p.detailsCache = {
        skillGaps: [
          { name: 'A', criticality: 'high' },
          { name: 'B', criticality: 'low' },
        ],
      };
    });
    const out = classifyRefinementAgainstSnapshot(before, after);
    expect(out.significant).toBe(true);
    expect(out.changes.some((c) => c.toLowerCase().includes('skill gap'))).toBe(
      true,
    );
  });
});
