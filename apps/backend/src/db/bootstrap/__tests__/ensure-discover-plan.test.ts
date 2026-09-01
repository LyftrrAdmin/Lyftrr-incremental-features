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

function makeSelectMock(rows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  return { select, from, where, limit };
}

function makeUpdateMock() {
  const where = vi.fn().mockResolvedValue(undefined);
  const set = vi.fn(() => ({ where }));
  const update = vi.fn(() => ({ set }));
  return { update, set, where };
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

  it('does not touch the cache when the row already existed with marketing_extras already set', async () => {
    const { insert } = makeInsertMock([]); // onConflictDoNothing → nothing returned
    const { select } = makeSelectMock([{ marketing_extras: ['already set'] }]);
    const { update, set } = makeUpdateMock();
    const db = { insert, select, update } as unknown as Parameters<typeof ensureDiscoverPlan>[0];

    await ensureDiscoverPlan(db);

    expect(set).not.toHaveBeenCalled();
    expect(mockInvalidateCache).not.toHaveBeenCalled();
  });

  it('self-heals marketing_extras when the existing row predates the column (still empty)', async () => {
    const { insert } = makeInsertMock([]); // onConflictDoNothing → nothing returned
    const { select } = makeSelectMock([{ marketing_extras: [] }]);
    const { update, set, where } = makeUpdateMock();
    const db = { insert, select, update } as unknown as Parameters<typeof ensureDiscoverPlan>[0];

    await ensureDiscoverPlan(db);

    expect(set).toHaveBeenCalledWith({
      marketing_extras: [
        '3–4 trajectory previews',
        'Basic roadmap (stage-level)',
        'Browse verified Lifters',
        'No credit card required',
      ],
    });
    expect(where).toHaveBeenCalledTimes(1);
    expect(mockInvalidateCache).toHaveBeenCalledTimes(1);
  });

  it('never self-heals when the row was just freshly inserted (avoids a redundant update)', async () => {
    const { insert } = makeInsertMock([{ slug: 'discover' }]);
    const db = { insert } as unknown as Parameters<typeof ensureDiscoverPlan>[0];

    // No select/update on the db mock at all — this must throw if the
    // self-heal branch is ever reached on the fresh-insert path.
    await expect(ensureDiscoverPlan(db)).resolves.toBeUndefined();
  });
});
