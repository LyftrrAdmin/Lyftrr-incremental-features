import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { trajectoryMilestones } from '../../db/schema/trajectory-milestones';

type MilestoneRow = typeof trajectoryMilestones.$inferSelect;

const { mockSet, mockGet, mockPublish } = vi.hoisted(() => ({
  mockSet: vi.fn(),
  mockGet: vi.fn(),
  mockPublish: vi.fn(),
}));

vi.mock('../../lib/redis', () => ({
  getRedisClient: vi.fn(() => ({ set: mockSet, get: mockGet })),
}));

vi.mock('../../services/trajectory-redis', () => ({
  publishTrajectoryUpd: mockPublish,
}));

import {
  recalculateAndCacheRoi,
  readRoiCache,
  roiCacheKey,
} from '../../services/roi-cache';

const NOW = new Date('2026-06-11T00:00:00.000Z');

function milestone(
  partial: Partial<MilestoneRow> & Pick<MilestoneRow, 'id' | 'status'>,
): MilestoneRow {
  return {
    name: 'Milestone',
    stage_id: 's1',
    trajectory_id: 'traj-1',
    milestone_order: 1,
    description: 'desc',
    recommended_actions: [],
    rationale: 'r',
    career_value_inr: 25_000,
    completion_percent: partial.status === 'done' ? 100 : 0,
    evidence_link: null,
    evidence_note: null,
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-06-01'),
    ...partial,
  };
}

describe('recalculateAndCacheRoi', () => {
  beforeEach(() => {
    mockSet.mockReset();
    mockGet.mockReset();
    mockPublish.mockReset();
    mockGet.mockResolvedValue(null); // default: cache miss
  });

  it('sums only completed milestones, writes the cache and emits roi_updated', async () => {
    const milestones = [
      milestone({ id: 'm1', status: 'done', career_value_inr: 20_000 }),
      milestone({ id: 'm2', status: 'done', career_value_inr: 30_000 }),
      milestone({ id: 'm3', status: 'in_progress', career_value_inr: 99_000 }),
    ];

    const { record, changed } = await recalculateAndCacheRoi(
      'user-1',
      milestones,
      NOW,
    );

    expect(changed).toBe(true);
    expect(record.totalValueInr).toBe(50_000);
    expect(record.milestoneContributionInr).toBe(50_000);
    expect(record.sessionsContributionInr).toBe(0);
    expect(record.thisMonthInr).toBe(50_000); // both done milestones in the 30d window
    expect(record.updatedAt).toBe(NOW.toISOString());

    expect(mockSet).toHaveBeenCalledWith(
      roiCacheKey('user-1'),
      JSON.stringify(record),
      'EX',
      expect.any(Number),
    );
    expect(mockPublish).toHaveBeenCalledWith('user-1', {
      type: 'roi_updated',
      totalValueInr: 50_000,
      thisMonthInr: 50_000,
      milestoneContributionInr: 50_000,
      sessionsContributionInr: 0,
    });
  });

  it('stays silent when the total is unchanged from the cache', async () => {
    mockGet.mockResolvedValue(
      JSON.stringify({
        totalValueInr: 20_000,
        thisMonthInr: 20_000,
        milestoneContributionInr: 20_000,
        sessionsContributionInr: 0,
        updatedAt: '2026-06-10T00:00:00.000Z',
      }),
    );

    const { changed } = await recalculateAndCacheRoi(
      'user-1',
      [milestone({ id: 'm1', status: 'done', career_value_inr: 20_000 })],
      NOW,
    );

    expect(changed).toBe(false);
    expect(mockSet).not.toHaveBeenCalled();
    expect(mockPublish).not.toHaveBeenCalled();
  });

  it('emits zero when a completed milestone is reverted to incomplete', async () => {
    mockGet.mockResolvedValue(
      JSON.stringify({
        totalValueInr: 25_000,
        thisMonthInr: 25_000,
        milestoneContributionInr: 25_000,
        sessionsContributionInr: 0,
        updatedAt: '2026-06-10T00:00:00.000Z',
      }),
    );

    const { record, changed } = await recalculateAndCacheRoi(
      'user-1',
      [milestone({ id: 'm1', status: 'not_started' })],
      NOW,
    );

    expect(changed).toBe(true);
    expect(record.totalValueInr).toBe(0);
    expect(mockPublish).toHaveBeenCalledWith('user-1', {
      type: 'roi_updated',
      totalValueInr: 0,
      thisMonthInr: 0,
      milestoneContributionInr: 0,
      sessionsContributionInr: 0,
    });
  });
});

describe('readRoiCache', () => {
  beforeEach(() => mockGet.mockReset());

  it('returns the parsed record on a hit', async () => {
    const rec = {
      totalValueInr: 50_000,
      thisMonthInr: 20_000,
      milestoneContributionInr: 50_000,
      sessionsContributionInr: 0,
      updatedAt: NOW.toISOString(),
    };
    mockGet.mockResolvedValue(JSON.stringify(rec));
    expect(await readRoiCache('user-1')).toEqual(rec);
  });

  it('returns null on a miss', async () => {
    mockGet.mockResolvedValue(null);
    expect(await readRoiCache('user-1')).toBeNull();
  });

  it('returns null on malformed cache data', async () => {
    mockGet.mockResolvedValue('not json{');
    expect(await readRoiCache('user-1')).toBeNull();
  });
});
