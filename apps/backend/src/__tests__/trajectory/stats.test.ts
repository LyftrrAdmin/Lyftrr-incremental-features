import { describe, expect, it } from 'vitest';
import {
  aggregateTrajectoryStats,
  expandSkillProgress,
  reconcileSkillProgress,
  stageCompletionPct,
  trajectoryProgressPct,
} from '../../services/trajectory-stats';

describe('trajectory-stats', () => {
  it('stageCompletionPct averages milestones', () => {
    const p = stageCompletionPct([
      { status: 'done', completionPercent: 0 },
      { status: 'not_started', completionPercent: 50 },
    ]);
    expect(p).toBe(75);
  });

  it('trajectoryProgressPct averages stages', () => {
    const p = trajectoryProgressPct([{ milestoneCompletion: 50 }, { milestoneCompletion: 100 }]);
    expect(p).toBe(75);
  });

  it('aggregateTrajectoryStats counts done and acquired', () => {
    const a = aggregateTrajectoryStats({
      milestones: [{ status: 'done' }, { status: 'not_started' }],
      skills: [{ status: 'acquired' }, { status: 'pending' }],
      estCompletionMonths: 18,
    });
    expect(a.milestonesDone).toBe(1);
    expect(a.skillsAcquired).toBe(1);
    expect(a.estCompletionMonths).toBe(18);
  });

  it('expandSkillProgress adds live skills the cached snapshot omitted', () => {
    const expanded = expandSkillProgress(
      [{ skill: 'Python', acquiredPct: 40, etaLabel: '~3 months' }],
      [
        { skill_name: 'Python', status: 'pending' },
        { skill_name: 'System Design', status: 'pending' },
        { skill_name: 'Leadership', status: 'acquired' },
      ],
    );
    expect(expanded.map((s) => s.skill)).toEqual([
      'Python',
      'System Design',
      'Leadership',
    ]);
    expect(expanded[2]?.acquiredPct).toBe(100);
  });

  it('reconcileSkillProgress marks live acquired skills at 100', () => {
    const reconciled = reconcileSkillProgress(
      [{ skill: 'Python', acquiredPct: 40, etaLabel: '~3 months' }],
      [{ skill_name: 'Python', status: 'acquired' }],
    );
    expect(reconciled[0]?.acquiredPct).toBe(100);
  });
});
