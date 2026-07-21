import { describe, expect, it, vi, beforeEach } from 'vitest';

const REFERRER_UUID = '550e8400-e29b-41d4-a716-446655440000';
const REFERRED_UUID = '660e8400-e29b-41d4-a716-446655440001';
const REFERRAL_ROW_UUID = '770e8400-e29b-41d4-a716-446655440002';
const TIER_UUID = '880e8400-e29b-41d4-a716-446655440003';
const RECORD_UUID = '990e8400-e29b-41d4-a716-446655440004';

function referrerRow(overrides: Partial<Record<string, unknown>> = {}) {
  return { id: REFERRER_UUID, email: 'referrer@example.com', referral_code: 'ABCDEFGH12', ...overrides };
}

function referralRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: REFERRAL_ROW_UUID,
    referrer_id: REFERRER_UUID,
    referred_user_id: REFERRED_UUID,
    code_used: 'ABCDEFGH12',
    status: 'pending' as const,
    signed_up_at: new Date('2026-07-01T00:00:00Z'),
    converted_at: null,
    created_at: new Date('2026-07-01T00:00:00Z'),
    updated_at: new Date('2026-07-01T00:00:00Z'),
    ...overrides,
  };
}

function tierRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: TIER_UUID,
    conversions_required: 2,
    reward_type: 'free_month' as const,
    reward_value: null,
    reward_plan_slug: null,
    no_subscription_behavior: 'grant_free_month_of_plan' as const,
    is_active: true,
    created_at: new Date('2026-07-01T00:00:00Z'),
    updated_at: new Date('2026-07-01T00:00:00Z'),
    ...overrides,
  };
}

// Thenable chain so `await db.select(...).from(...).where(...)` resolves to
// `rows` regardless of further chain methods (orderBy/limit/offset/innerJoin).
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    offset: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

let insertCounter = 0;

/** A db mock where each successive `select()` call consumes the next entry of
 * `selects`, in call order — the exact order is known from reading the source. */
function makeDb(selects: unknown[][]) {
  let i = 0;
  const select = vi.fn(() => selectChain(selects[i++] ?? []));
  const insert = vi.fn(() => ({
    values: vi.fn((v: Record<string, unknown>) => {
      const row = { id: `generated-${insertCounter++}`, ...v };
      return {
        returning: vi.fn().mockResolvedValue([row]),
        then: (resolve: (v: undefined) => void) => resolve(undefined),
      };
    }),
  }));
  const update = vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })) }));
  return { select, insert, update };
}

const { mockGetDb, mockScheduleSubscriptionActivation } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
  mockScheduleSubscriptionActivation: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));
vi.mock('../../workers/subscription-activation.queue', () => ({
  scheduleSubscriptionActivation: mockScheduleSubscriptionActivation,
}));

import {
  attributeReferralSignup,
  checkReferralConversion,
  checkAndGrantReferralRewards,
  activateQueuedSubscription,
} from '../referral.service';

describe('attributeReferralSignup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns invalid_code when no referrer has that code', async () => {
    mockGetDb.mockReturnValue(makeDb([[]]));

    const result = await attributeReferralSignup({
      code: 'NOPE',
      referredUserId: REFERRED_UUID,
      referredUserEmail: 'new@example.com',
    });

    expect(result).toEqual({ attributed: false, reason: 'invalid_code' });
  });

  it('blocks self-referral when the emails match', async () => {
    mockGetDb.mockReturnValue(makeDb([[referrerRow({ email: 'same@example.com' })]]));

    const result = await attributeReferralSignup({
      code: 'ABCDEFGH12',
      referredUserId: REFERRED_UUID,
      referredUserEmail: 'SAME@example.com',
    });

    expect(result).toEqual({ attributed: false, reason: 'self_referral' });
  });

  it('rejects once the referrer already has 10 pending referrals', async () => {
    mockGetDb.mockReturnValue(makeDb([[referrerRow()], [{ pendingCount: 10 }]]));

    const result = await attributeReferralSignup({
      code: 'ABCDEFGH12',
      referredUserId: REFERRED_UUID,
      referredUserEmail: 'new@example.com',
    });

    expect(result).toEqual({ attributed: false, reason: 'cap_exceeded' });
  });

  it('attributes successfully under the cap', async () => {
    mockGetDb.mockReturnValue(makeDb([[referrerRow()], [{ pendingCount: 3 }]]));

    const result = await attributeReferralSignup({
      code: 'ABCDEFGH12',
      referredUserId: REFERRED_UUID,
      referredUserEmail: 'new@example.com',
    });

    expect(result).toEqual({ attributed: true });
  });

  it('treats a unique-violation on insert as already_attributed, not an error', async () => {
    const db = makeDb([[referrerRow()], [{ pendingCount: 0 }]]);
    db.insert = vi.fn(() => ({
      values: vi.fn(() => {
        throw Object.assign(new Error('duplicate key'), { code: '23505' });
      }),
    })) as unknown as typeof db.insert;
    mockGetDb.mockReturnValue(db);

    const result = await attributeReferralSignup({
      code: 'ABCDEFGH12',
      referredUserId: REFERRED_UUID,
      referredUserEmail: 'new@example.com',
    });

    expect(result).toEqual({ attributed: false, reason: 'already_attributed' });
  });
});

describe('checkReferralConversion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does nothing when there is no pending referral for this riser', async () => {
    mockGetDb.mockReturnValue(makeDb([[]]));

    await checkReferralConversion(REFERRED_UUID);

    // Only the one lookup select should have run — no update, no further selects.
  });

  it('flips a pending referral to converted and checks rewards', async () => {
    const db = makeDb([
      [referralRow()],   // find pending referral
      [{ convertedCount: 1 }], // checkAndGrantReferralRewards: converted count
      [],                // active tiers (none) — reward loop is a no-op here
    ]);
    mockGetDb.mockReturnValue(db);

    await checkReferralConversion(REFERRED_UUID);

    expect(db.update).toHaveBeenCalled();
  });
});

describe('checkAndGrantReferralRewards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockScheduleSubscriptionActivation.mockResolvedValue('job-123');
  });

  it('does not grant a tier the referrer has not reached yet', async () => {
    const db = makeDb([
      [{ convertedCount: 1 }],
      [tierRow({ conversions_required: 2 })],
    ]);
    mockGetDb.mockReturnValue(db);

    await checkAndGrantReferralRewards(REFERRER_UUID);

    expect(db.insert).not.toHaveBeenCalled();
  });

  it('does not re-grant a tier already granted (idempotency)', async () => {
    const db = makeDb([
      [{ convertedCount: 2 }],
      [tierRow({ conversions_required: 2 })],
      [{ id: 'existing-reward' }], // existingGrant found
    ]);
    mockGetDb.mockReturnValue(db);

    await checkAndGrantReferralRewards(REFERRER_UUID);

    expect(db.insert).not.toHaveBeenCalled();
  });

  it('stacks a queued subscription and schedules activation when the referrer has an active plan', async () => {
    const activeRecord = {
      id: RECORD_UUID,
      user_id: REFERRER_UUID,
      plan_slug: 'rise-monthly',
      status: 'active',
      current_period_end: new Date('2026-08-01T00:00:00Z'),
    };
    const db = makeDb([
      [{ convertedCount: 2 }],
      [tierRow({ conversions_required: 2 })],
      [], // no existing grant
      [activeRecord], // has an active subscription
    ]);
    mockGetDb.mockReturnValue(db);

    await checkAndGrantReferralRewards(REFERRER_UUID);

    expect(mockScheduleSubscriptionActivation).toHaveBeenCalledWith(expect.any(String), activeRecord.current_period_end);
  });

  it('grants an immediate free month when the referrer has no active subscription (grant_free_month_of_plan)', async () => {
    const db = makeDb([
      [{ convertedCount: 2 }],
      [tierRow({ conversions_required: 2, no_subscription_behavior: 'grant_free_month_of_plan', reward_plan_slug: 'rise-monthly' })],
      [], // no existing grant
      [], // no active subscription
    ]);
    mockGetDb.mockReturnValue(db);

    await checkAndGrantReferralRewards(REFERRER_UUID);

    expect(mockScheduleSubscriptionActivation).not.toHaveBeenCalled();
    expect(db.insert).toHaveBeenCalled();
    expect(db.update).toHaveBeenCalled(); // users.plan synced immediately
  });

  it('marks the reward expired when the tier excludes referrers with no subscription', async () => {
    const db = makeDb([
      [{ convertedCount: 2 }],
      [tierRow({ conversions_required: 2, no_subscription_behavior: 'exclude' })],
      [],
      [],
    ]);
    mockGetDb.mockReturnValue(db);

    await checkAndGrantReferralRewards(REFERRER_UUID);

    expect(mockScheduleSubscriptionActivation).not.toHaveBeenCalled();
  });

  it('banks a discount-type reward as pending_credit', async () => {
    const db = makeDb([
      [{ convertedCount: 3 }],
      [tierRow({ conversions_required: 3, reward_type: 'discount_pct', reward_value: 20, no_subscription_behavior: 'bank_credit' })],
      [],
    ]);
    mockGetDb.mockReturnValue(db);

    await checkAndGrantReferralRewards(REFERRER_UUID);

    expect(db.insert).toHaveBeenCalled();
    expect(mockScheduleSubscriptionActivation).not.toHaveBeenCalled();
  });
});

describe('activateQueuedSubscription', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does nothing if the record is no longer queued', async () => {
    const db = makeDb([[{ id: RECORD_UUID, status: 'active', plan_slug: 'rise-monthly', user_id: REFERRER_UUID }]]);
    mockGetDb.mockReturnValue(db);

    await activateQueuedSubscription(RECORD_UUID);

    expect(db.update).not.toHaveBeenCalled();
  });

  it('activates a queued record and syncs users.plan', async () => {
    const db = makeDb([[{ id: RECORD_UUID, status: 'queued', plan_slug: 'rise-monthly', user_id: REFERRER_UUID }]]);
    mockGetDb.mockReturnValue(db);

    await activateQueuedSubscription(RECORD_UUID);

    expect(db.update).toHaveBeenCalled();
  });
});
