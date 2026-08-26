import { describe, expect, it, vi, beforeEach } from 'vitest';

const { mockInvalidateCache } = vi.hoisted(() => ({
  mockInvalidateCache: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../../lib/plan-features', () => ({
  invalidatePlanFeaturesCache: mockInvalidateCache,
}));

import { ensureDiscoverPlan } from '../ensure-discover-plan';

function makeInsertMock(returningRows: unknown[]) {
  const returning = vi.fn().mockResolvedValue(returningRows);
  const onConflictDoNothing = vi.fn(() => ({ returning }));
  const values = vi.fn(() => ({ onConflictDoNothing }));
  const insert = vi.fn(() => ({ values }));
  return { insert, values, onConflictDoNothing, returning };
}

describe('ensureDiscoverPlan', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('inserts the discover row with insert-only (onConflictDoNothing), never onConflictDoUpdate', async () => {
    const { insert, values, onConflictDoNothing } = makeInsertMock([{ slug: 'discover' }]);
    const db = { insert } as unknown as Parameters<typeof ensureDiscoverPlan>[0];

    await ensureDiscoverPlan(db);

    expect(insert).toHaveBeenCalledTimes(1);
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'discover',
        display_name: 'Discover',
        price_inr: 0,
        session_limit: 1,
        gates: {
          lifterBooking: false, communityAccess: false, milestoneTracking: false,
          roiSummary: false, roadmapDetail: false, trajectoryDetail: false,
          trajectoryRefinement: false, pulseInsights: false,
        },
        refinement_limit: 0,
        refinement_cooldown_days: 0,
        pulse_insights_per_week: 0,
        razorpay_plan_id: null,
        is_active: true,
      }),
    );
    expect(onConflictDoNothing).toHaveBeenCalledTimes(1);
    // onConflictDoNothing takes no set object — this must never revert an
    // admin's PATCH-edited gates/limits back to these hardcoded defaults.
    expect(onConflictDoNothing).toHaveBeenCalledWith();
  });

  it('invalidates the plan-features cache when a new row was actually inserted', async () => {
    const { insert } = makeInsertMock([{ slug: 'discover' }]);
    const db = { insert } as unknown as Parameters<typeof ensureDiscoverPlan>[0];

    await ensureDiscoverPlan(db);

    expect(mockInvalidateCache).toHaveBeenCalledTimes(1);
  });

  it('does not touch the cache on the common no-op case (row already existed)', async () => {
    const { insert } = makeInsertMock([]); // onConflictDoNothing → nothing returned
    const db = { insert } as unknown as Parameters<typeof ensureDiscoverPlan>[0];

    await ensureDiscoverPlan(db);

    expect(mockInvalidateCache).not.toHaveBeenCalled();
  });
});
