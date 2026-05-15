import { describe, expect, it } from 'vitest';
import { aggregateTrajectoryStats, stageCompletionPct, trajectoryProgressPct } from '../../services/trajectory-stats';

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
});
