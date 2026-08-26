import { describe, expect, it } from 'vitest';
import { buildRoiPayload } from '../../services/roi.service';
import type { trajectoryMilestones } from '../../db/schema/trajectory-milestones';

type MilestoneRow = typeof trajectoryMilestones.$inferSelect;

const NOW = new Date('2026-06-11T00:00:00.000Z');

function milestone(
  partial: Partial<MilestoneRow> &
    Pick<MilestoneRow, 'id' | 'name' | 'status'>,
): MilestoneRow {
  return {
    stage_id: 's1',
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

describe('buildRoiPayload', () => {
  const milestones: MilestoneRow[] = [
    milestone({
      id: 'm1',
      name: 'SQL Basics',
      status: 'done',
      career_value_inr: 20_000,
      updated_at: new Date('2026-06-01'), // within current 30d
    }),
    milestone({
      id: 'm2',
      name: 'User Research',
      status: 'done',
      career_value_inr: 30_000,
      updated_at: new Date('2026-04-20'), // within previous 30d
    }),
    milestone({
      id: 'm3',
      name: 'Product Analytics',
      status: 'done',
      career_value_inr: 10_000,
      updated_at: new Date('2026-01-01'), // older than both windows
    }),
    milestone({
      id: 'm4',
      name: 'A/B Testing',
      status: 'in_progress',
      career_value_inr: 25_000,
    }),
  ];

  it('sums all completed milestones into the total and milestone contribution', () => {
    const roi = buildRoiPayload({ milestones, plan: 'rise', now: NOW, isGated: false });
    expect(roi.milestoneContributionInr).toBe(60_000);
    expect(roi.totalValueInr).toBe(60_000);
    expect(roi.sessionsContributionInr).toBe(0);
    expect(roi.stageContributionInr).toBe(0);
    expect(roi.isGated).toBe(false);
    expect(roi.currency).toBe('INR');
  });

  it('exposes all three source bars with session/stage at zero', () => {
    const roi = buildRoiPayload({ milestones, plan: 'rise', now: NOW, isGated: false });
    expect(roi.breakdown.map((b) => [b.source, b.valueInr])).toEqual([
      ['milestone', 60_000],
      ['session', 0],
      ['stage', 0],
    ]);
  });

  it('builds a newest-first history of milestone events from the last 90 days', () => {
    const roi = buildRoiPayload({ milestones, plan: 'rise', now: NOW, isGated: false });
    // m3 (2026-01-01) predates the 90-day window and m4 is in_progress — both
    // excluded. Remaining are newest first: m1 (2026-06-01), m2 (2026-04-20).
    expect(roi.history).toHaveLength(2);
    expect(roi.history.map((h) => h.label)).toEqual([
      'SQL Basics',
      'User Research',
    ]);
    expect(roi.history.every((h) => h.source === 'milestone')).toBe(true);
    expect(roi.history[0]!.id).toMatch(/^ms_/);
    expect(roi.history[0]!.valueInr).toBe(20_000);
  });

  it('computes this-month and period comparison from updated_at windows', () => {
    const roi = buildRoiPayload({ milestones, plan: 'rise', now: NOW, isGated: false });
    expect(roi.thisMonthInr).toBe(20_000); // m1 only
    expect(roi.periodComparison).toEqual({
      currentInr: 20_000,
      previousInr: 30_000,
      deltaInr: -10_000,
      deltaPct: -33,
    });
  });

  it('returns null deltaPct when the previous period had no value', () => {
    const roi = buildRoiPayload({
      milestones: [
        milestone({
          id: 'm1',
          name: 'SQL Basics',
          status: 'done',
          career_value_inr: 20_000,
          updated_at: new Date('2026-06-01'),
        }),
      ],
      plan: 'rise',
      now: NOW,
      isGated: false,
    });
    expect(roi.periodComparison).toEqual({
      currentInr: 20_000,
      previousInr: 0,
      deltaInr: 20_000,
      deltaPct: null,
    });
  });

  it('redacts everything but the total for discover', () => {
    const roi = buildRoiPayload({ milestones, plan: 'discover', now: NOW, isGated: true });
    expect(roi.isGated).toBe(true);
    expect(roi.totalValueInr).toBe(60_000); // total stays real
    expect(roi.thisMonthInr).toBe(0);
    expect(roi.milestoneContributionInr).toBe(0);
    expect(roi.breakdown).toEqual([]);
    expect(roi.history).toEqual([]);
    expect(roi.periodComparison).toBeNull();
  });
});
