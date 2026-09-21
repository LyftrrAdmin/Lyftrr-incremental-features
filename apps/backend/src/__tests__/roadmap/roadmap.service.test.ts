import { describe, expect, it } from 'vitest';
import {
  buildRoadmapPayload,
  deriveStageStatuses,
  mapStageSkillGaps,
} from '../../services/roadmap.service';
import type { careerTrajectories } from '../../db/schema/career-trajectories';
import type { trajectoryStages } from '../../db/schema/trajectory-stages';
import type { trajectoryMilestones } from '../../db/schema/trajectory-milestones';
import type { trajectorySkills } from '../../db/schema/trajectory-skills';

type TrajectoryRow = typeof careerTrajectories.$inferSelect;
type StageRow = typeof trajectoryStages.$inferSelect;
type MilestoneRow = typeof trajectoryMilestones.$inferSelect;
type SkillRow = typeof trajectorySkills.$inferSelect;

function stage(
  partial: Partial<StageRow> & Pick<StageRow, 'id' | 'stage_number' | 'name'>,
): StageRow {
  return {
    trajectory_id: 'traj-1',
    timeline_label: 'Month 1-3',
    milestone_count: 2,
    blockers: [],
    created_at: new Date('2026-01-01'),
    ...partial,
  };
}

function milestone(
  partial: Partial<MilestoneRow> &
    Pick<MilestoneRow, 'id' | 'stage_id' | 'name' | 'status'>,
): MilestoneRow {
  return {
    trajectory_id: 'traj-1',
    milestone_order: 1,
    description: 'Complete the exercise',
    recommended_actions: [],
    rationale: 'Core skill',
    career_value_inr: 25_000,
    completion_percent: partial.status === 'done' ? 100 : 0,
    evidence_link: null,
    evidence_note: null,
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-03-01'),
    ...partial,
  };
}

function skill(
  partial: Partial<SkillRow> &
    Pick<SkillRow, 'id' | 'stage_id' | 'skill_name' | 'status'>,
): SkillRow {
  return {
    trajectory_id: 'traj-1',
    skill_key: null,
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-03-01'),
    ...partial,
  };
}

function trajectory(partial: Partial<TrajectoryRow> = {}): TrajectoryRow {
  return {
    id: 'traj-1',
    user_id: 'user-1',
    generation_id: 'gen-1',
    status: 'ready',
    selected_path_id: 'path-1',
    path_name: 'Product Manager → Senior PM',
    match_score_pct: 88,
    roi_indicator: '2x',
    salary_lpa: '18-22',
    timeline_label: '18 months',
    refinement_count: 0,
    is_first_refinement_used: false,
    previous_snapshot: null,
    trajectory_updated: false,
    trajectory_update_changes: null,
    details_cache: null,
    this_week_actions: null,
    this_week_actions_refresh_on: null,
    generated_at: new Date('2026-03-01'),
    last_refined_at: null,
    sessions_count: 0,
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-03-01'),
    ...partial,
  } as TrajectoryRow;
}

describe('deriveStageStatuses', () => {
  it('marks completed, active, and pending stages in order', () => {
    const s1 = stage({ id: 's1', stage_number: 1, name: 'Foundations' });
    const s2 = stage({ id: 's2', stage_number: 2, name: 'Data-Driven PM' });
    const s3 = stage({ id: 's3', stage_number: 3, name: 'Strategic PM' });
    const result = deriveStageStatuses([
      { stage: s1, pct: 100 },
      { stage: s2, pct: 40 },
      { stage: s3, pct: 0 },
    ]);
    expect(result.map((r) => r.status)).toEqual([
      'completed',
      'active',
      'pending',
    ]);
  });
});

describe('buildRoadmapPayload', () => {
  const stages = [
    stage({ id: 's1', stage_number: 1, name: 'Foundations' }),
    stage({ id: 's2', stage_number: 2, name: 'Data-Driven PM' }),
    stage({ id: 's3', stage_number: 3, name: 'Strategic PM' }),
    stage({ id: 's4', stage_number: 4, name: 'Senior PM' }),
  ];

  const milestones: MilestoneRow[] = [
    milestone({
      id: 'm1',
      stage_id: 's1',
      name: 'SQL Basics',
      status: 'done',
      milestone_order: 1,
      career_value_inr: 20_000,
    }),
    milestone({
      id: 'm2',
      stage_id: 's1',
      name: 'User Research',
      status: 'done',
      milestone_order: 2,
      career_value_inr: 30_000,
    }),
    milestone({
      id: 'm3',
      stage_id: 's2',
      name: 'SQL Advanced',
      status: 'in_progress',
      milestone_order: 1,
      description: 'Master complex queries and window functions',
      completion_percent: 50,
      career_value_inr: 25_000,
    }),
    milestone({
      id: 'm4',
      stage_id: 's2',
      name: 'A/B Testing Framework',
      status: 'not_started',
      milestone_order: 2,
      description: 'Design and run experiments',
      career_value_inr: 25_000,
    }),
    milestone({
      id: 'm5',
      stage_id: 's3',
      name: 'Roadmap Planning',
      status: 'not_started',
      milestone_order: 1,
    }),
  ];

  const skills: SkillRow[] = [
    skill({
      id: 'sk1',
      stage_id: 's1',
      skill_name: 'Product Thinking',
      status: 'acquired',
    }),
    skill({
      id: 'sk2',
      stage_id: 's1',
      skill_name: 'User Research',
      status: 'acquired',
    }),
    skill({
      id: 'sk3',
      stage_id: 's2',
      skill_name: 'SQL Advanced',
      status: 'pending',
    }),
    skill({
      id: 'sk4',
      stage_id: 's2',
      skill_name: 'A/B Testing',
      status: 'pending',
    }),
    skill({
      id: 'sk5',
      stage_id: 's2',
      skill_name: 'Data Visualization',
      status: 'acquired',
    }),
  ];

  it('returns summary counts and active stage metadata', () => {
    const body = buildRoadmapPayload({
      trajectory: trajectory(),
      stages,
      milestones,
      skills,
      plan: 'rise',
      isGated: false,
    });

    expect(body.pathName).toBe('Product Manager → Senior PM');
    expect(body.summary.milestonesComplete).toBe(2);
    expect(body.summary.milestonesTotal).toBe(5);
    expect(body.summary.totalValueUnlockedInr).toBe(50_000);
    expect(body.summary.currentStageNumber).toBe(2);
    expect(body.summary.currentStageName).toBe('Data-Driven PM');
    expect(body.isGated).toBe(false);
  });

  it('computes thisMonthInr from completions within the rolling 30-day window', () => {
    // m1 + m2 are done with updated_at 2026-03-01; both fall inside 30d of this `now`.
    const body = buildRoadmapPayload({
      trajectory: trajectory(),
      stages,
      milestones,
      skills,
      plan: 'rise',
      isGated: false,
      now: new Date('2026-03-15'),
    });
    expect(body.summary.thisMonthInr).toBe(50_000);
  });

  it('thisMonthInr excludes completions older than 30 days; total is unaffected', () => {
    const body = buildRoadmapPayload({
      trajectory: trajectory(),
      stages,
      milestones,
      skills,
      plan: 'rise',
      isGated: false,
      now: new Date('2026-06-11'),
    });
    expect(body.summary.thisMonthInr).toBe(0);
    expect(body.summary.totalValueUnlockedInr).toBe(50_000);
  });

  it('includes milestones on every stage for paid plans', () => {
    const body = buildRoadmapPayload({
      trajectory: trajectory(),
      stages,
      milestones,
      skills,
      plan: 'rise',
      isGated: false,
    });

    const byNumber = Object.fromEntries(
      body.stages.map((s) => [s.number, s.milestones.length]),
    );
    expect(byNumber[1]).toBe(2);
    expect(byNumber[2]).toBe(2);
    expect(byNumber[3]).toBe(1);
    expect(byNumber[4]).toBe(0);
  });

  it('maps completion criteria and completedAt on milestones in any stage', () => {
    const body = buildRoadmapPayload({
      trajectory: trajectory(),
      stages,
      milestones,
      skills,
      plan: 'rise',
      isGated: false,
    });

    const active = body.stages.find((s) => s.status === 'active')!;
    const sql = active.milestones.find((m) => m.name === 'SQL Advanced')!;
    expect(sql.completionCriteria).toBe(
      'Master complex queries and window functions',
    );
    expect(sql.status).toBe('in_progress');
    expect(sql.id).toMatch(/^ms_/);

    const completed = body.stages.find((s) => s.status === 'completed')!;
    const done = completed.milestones.find((m) => m.name === 'User Research')!;
    expect(done.status).toBe('done');
    expect(done.completedAt).toBe('2026-03-01T00:00:00.000Z');
  });

  it('maps per-stage skill gaps from trajectory skills', () => {
    const body = buildRoadmapPayload({
      trajectory: trajectory(),
      stages,
      milestones,
      skills,
      plan: 'rise',
      isGated: false,
    });

    const stage1 = body.stages.find((s) => s.number === 1)!;
    expect(stage1.skillGaps.have.map((s) => s.name)).toEqual([
      'Product Thinking',
      'User Research',
    ]);
    expect(stage1.skillGaps.need).toEqual([]);

    const stage2 = body.stages.find((s) => s.number === 2)!;
    expect(stage2.skillGaps.have.map((s) => s.name)).toEqual([
      'Data Visualization',
    ]);
    expect(stage2.skillGaps.need.map((s) => s.name)).toEqual([
      'SQL Advanced',
      'A/B Testing',
    ]);
  });

  it('mapStageSkillGaps splits acquired and pending', () => {
    expect(
      mapStageSkillGaps([
        skill({
          id: 'a',
          stage_id: 's1',
          skill_name: 'React',
          status: 'acquired',
        }),
        skill({
          id: 'b',
          stage_id: 's1',
          skill_name: 'GraphQL',
          status: 'pending',
        }),
      ]),
    ).toEqual({
      have: [{ name: 'React' }],
      need: [{ name: 'GraphQL' }],
    });
  });

  it('progressPct counts a genuinely-done future-stage milestone (D117 superseded)', () => {
    // D117 originally asserted this must stay 0% — back when a milestone
    // could reach 'done'-looking data via the auto-review_pending shortcut
    // in persistMilestonesPayload without the Riser doing anything (see
    // trajectory-job-processor.ts, removed 2026-09-18). That shortcut was
    // the only way a future-stage milestone could show fake progress, and
    // it's gone: status 'done' can now only be set by patchMilestone's
    // Review action, which itself requires every real activity on that
    // milestone to be checked off first. So a 'done' milestone anywhere —
    // including one in a stage the Riser jumped ahead to — represents real,
    // completed work and should count toward the whole-trajectory
    // percentage (see roadmap.service.ts's buildRoadmapPayload: progressPct
    // is now milestonesComplete/milestonesTotal, not a stage-gated average).
    const freshMilestones: MilestoneRow[] = [
      milestone({
        id: 'm1',
        stage_id: 's1',
        name: 'SQL Basics',
        status: 'not_started',
        milestone_order: 1,
      }),
      milestone({
        id: 'm2',
        stage_id: 's1',
        name: 'User Research',
        status: 'not_started',
        milestone_order: 2,
      }),
      milestone({
        id: 'm3',
        stage_id: 's3',
        name: 'Roadmap Planning',
        status: 'done',
        milestone_order: 1,
      }),
    ];

    const body = buildRoadmapPayload({
      trajectory: trajectory(),
      stages,
      milestones: freshMilestones,
      skills: [],
      plan: 'rise',
      isGated: false,
    });

    expect(body.summary.currentStageNumber).toBe(1);
    expect(body.summary.progressPct).toBe(33);
  });

  it('strips milestone and skill gap details on discover plan', () => {
    const body = buildRoadmapPayload({
      trajectory: trajectory(),
      stages,
      milestones,
      skills,
      plan: 'discover',
      isGated: true,
    });

    expect(body.isGated).toBe(true);
    expect(body.stages.every((s) => s.milestones.length === 0)).toBe(true);
    expect(
      body.stages.every(
        (s) => s.skillGaps.have.length === 0 && s.skillGaps.need.length === 0,
      ),
    ).toBe(true);
    expect(body.stages.map((s) => s.status)).toEqual([
      'completed',
      'active',
      'pending',
      'pending',
    ]);
  });
});
