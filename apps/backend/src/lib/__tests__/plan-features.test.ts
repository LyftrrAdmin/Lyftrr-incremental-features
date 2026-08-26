import { describe, expect, it, vi, beforeEach } from 'vitest';

// Same "cache HIT means getDb() never gets called" pattern as
// connect-lifters.service.test.ts/pulse.service.test.ts — most tests here
// exercise the Redis-cache-hit path (the common case), with a couple of
// dedicated tests for the cache-MISS → DB-fallback path, since that path is
// real (a cold cache after a deploy, or the 30s in-process memo expiring)
// and untested otherwise.
function planRow(overrides: Partial<{
  session_limit: number | null;
  gates: Record<string, boolean>;
  refinement_limit: number | null;
  refinement_cooldown_days: number;
  pulse_insights_per_week: number | null;
}> = {}) {
  return {
    session_limit: 0,
    gates: {
      lifterBooking: false, communityAccess: false, milestoneTracking: false,
      roiSummary: false, roadmapDetail: false, trajectoryDetail: false,
      trajectoryRefinement: false, pulseInsights: false,
    },
    refinement_limit: 0,
    refinement_cooldown_days: 0,
    pulse_insights_per_week: 0,
    ...overrides,
  };
}

const CACHE_FIXTURE = {
  discover: planRow(),
  'rise-monthly': planRow({
    session_limit: 4,
    gates: {
      lifterBooking: true, communityAccess: false, milestoneTracking: true,
      roiSummary: true, roadmapDetail: true, trajectoryDetail: true,
      trajectoryRefinement: true, pulseInsights: true,
    },
    refinement_limit: 5,
    refinement_cooldown_days: 7,
    pulse_insights_per_week: 3,
  }),
  'accelerate-monthly': planRow({
    session_limit: null,
    gates: {
      lifterBooking: true, communityAccess: true, milestoneTracking: true,
      roiSummary: true, roadmapDetail: true, trajectoryDetail: true,
      trajectoryRefinement: true, pulseInsights: true,
    },
    refinement_limit: null,
    refinement_cooldown_days: 0,
    pulse_insights_per_week: null,
  }),
};

const { mockRedisGet, mockRedisSet, mockRedisDel } = vi.hoisted(() => ({
  mockRedisGet: vi.fn(),
  mockRedisSet: vi.fn().mockResolvedValue('OK'),
  mockRedisDel: vi.fn().mockResolvedValue(1),
}));
vi.mock('../redis', () => ({
  getRedisClient: () => ({ get: mockRedisGet, set: mockRedisSet, del: mockRedisDel }),
}));

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));
vi.mock('../../db', () => ({ getDb: mockGetDb }));

// Fresh module state per test — the 30s in-process memo (memoCache) would
// otherwise leak a cache-hit result into a later test's cache-miss scenario.
beforeEach(() => {
  vi.resetModules();
  mockRedisGet.mockReset().mockResolvedValue(JSON.stringify(CACHE_FIXTURE));
  mockGetDb.mockReset();
});

describe('hasFeature / getSessionLimit (cache-hit path)', () => {
  it('discover has no features and a 0 session limit', async () => {
    const { hasFeature, getSessionLimit } = await import('../plan-features');
    expect(await hasFeature('discover', 'lifterBooking')).toBe(false);
    expect(await getSessionLimit('discover')).toBe(0);
  });

  it('rise has lifterBooking but not communityAccess, session limit 4', async () => {
    const { hasFeature, getSessionLimit } = await import('../plan-features');
    expect(await hasFeature('rise', 'lifterBooking')).toBe(true);
    expect(await hasFeature('rise', 'communityAccess')).toBe(false);
    expect(await getSessionLimit('rise')).toBe(4);
  });

  it('accelerate has every gate and an unlimited (null) session limit', async () => {
    const { hasFeature, getSessionLimit } = await import('../plan-features');
    expect(await hasFeature('accelerate', 'lifterBooking')).toBe(true);
    expect(await hasFeature('accelerate', 'communityAccess')).toBe(true);
    expect(await getSessionLimit('accelerate')).toBeNull();
  });
});

describe('canBookAnotherSession — the actual booking-quota decision', () => {
  it('discover can never book, regardless of how many sessions used (0)', async () => {
    const { canBookAnotherSession } = await import('../plan-features');
    expect(await canBookAnotherSession('discover', 0)).toBe(false);
  });

  it('rise can book while strictly under its 4-session limit', async () => {
    const { canBookAnotherSession } = await import('../plan-features');
    expect(await canBookAnotherSession('rise', 0)).toBe(true);
    expect(await canBookAnotherSession('rise', 3)).toBe(true);
  });

  it('rise is blocked exactly AT the limit, not just over it (off-by-one check)', async () => {
    const { canBookAnotherSession } = await import('../plan-features');
    expect(await canBookAnotherSession('rise', 4)).toBe(false);
  });

  it('rise stays blocked well past the limit', async () => {
    const { canBookAnotherSession } = await import('../plan-features');
    expect(await canBookAnotherSession('rise', 11)).toBe(false);
  });

  it('accelerate can always book — null session_limit means unlimited regardless of count', async () => {
    const { canBookAnotherSession } = await import('../plan-features');
    expect(await canBookAnotherSession('accelerate', 0)).toBe(true);
    expect(await canBookAnotherSession('accelerate', 500)).toBe(true);
  });
});

describe('cache-miss path — falls through to the DB and still gives correct answers', () => {
  it('reads gates/session_limit from getDb() when Redis has no cached entry', async () => {
    mockRedisGet.mockResolvedValue(null);
    const dbRows = [
      { slug: 'discover', session_limit: 0, gates: planRow().gates, refinement_limit: 0, refinement_cooldown_days: 0, pulse_insights_per_week: 0 },
      { slug: 'rise-monthly', session_limit: 4, gates: CACHE_FIXTURE['rise-monthly'].gates, refinement_limit: 5, refinement_cooldown_days: 7, pulse_insights_per_week: 3 },
    ];
    const chain = {
      from: vi.fn(() => chain),
      then: (resolve: (v: unknown[]) => void) => resolve(dbRows),
    };
    mockGetDb.mockReturnValue({ select: vi.fn(() => chain) });

    const { hasFeature, getSessionLimit, canBookAnotherSession } = await import('../plan-features');
    expect(await hasFeature('rise', 'lifterBooking')).toBe(true);
    expect(await getSessionLimit('rise')).toBe(4);
    expect(await canBookAnotherSession('rise', 4)).toBe(false);
  });

  it('fails closed (denies everything) if a tier has no row at all — e.g. PROD with no Accelerate Razorpay plan', async () => {
    mockRedisGet.mockResolvedValue(null);
    const dbRows = [
      { slug: 'discover', session_limit: 0, gates: planRow().gates, refinement_limit: 0, refinement_cooldown_days: 0, pulse_insights_per_week: 0 },
      // no 'accelerate-monthly' row at all — matches PROD's real state today
    ];
    const chain = {
      from: vi.fn(() => chain),
      then: (resolve: (v: unknown[]) => void) => resolve(dbRows),
    };
    mockGetDb.mockReturnValue({ select: vi.fn(() => chain) });

    const { hasFeature, canBookAnotherSession } = await import('../plan-features');
    expect(await hasFeature('accelerate', 'lifterBooking')).toBe(false);
    expect(await canBookAnotherSession('accelerate', 0)).toBe(false);
  });
});

describe('invalidatePlanFeaturesCache', () => {
  it('clears both the plan-features key and the payments:plans:v1 key', async () => {
    const { invalidatePlanFeaturesCache } = await import('../plan-features');
    await invalidatePlanFeaturesCache();
    expect(mockRedisDel).toHaveBeenCalledWith('plan-features:v1', 'payments:plans:v1');
  });
});
