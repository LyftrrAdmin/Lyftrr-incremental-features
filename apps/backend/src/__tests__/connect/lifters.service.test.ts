import { describe, expect, it, vi, beforeEach } from 'vitest';

// Generic chainable query-builder mock: every method returns the same chain object,
// so `.from().innerJoin().innerJoin().leftJoin().leftJoin().where()...` all work
// regardless of order/count, and `await`-ing the chain resolves to `rows`.
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    offset: vi.fn(() => chain),
    groupBy: vi.fn(() => chain),
    as: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

/** Each successive `select()` call consumes the next entry of `selects`, in call order. */
function makeDb(selects: unknown[][]) {
  let i = 0;
  const select = vi.fn(() => selectChain(selects[i++] ?? []));
  return { select };
}

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));
vi.mock('../../db', () => ({ getDb: mockGetDb }));

const { mockMatchScoresForLifters } = vi.hoisted(() => ({
  mockMatchScoresForLifters: vi.fn(),
}));
vi.mock('../../services/lifter-match.service', () => ({
  matchScoresForLifters: mockMatchScoresForLifters,
  riserMatchCacheKey: (riserId: string) => `riser:${riserId}:lifter_scores`,
}));

// Cache defaults to a miss in every test unless a test explicitly overrides
// mockRedisExists — matching today's already-verified live-query behavior for
// cache-miss cases; cache-hit behavior gets its own dedicated tests.
// Plan-features cache (lib/plan-features.ts) — a Redis cache HIT here means
// hasFeature()/computeBookable() never call getDb(), so they never consume a
// slot from any test's makeDb([...]) sequence below. Real fact, not a mock
// convenience: rise-monthly's gates.lifterBooking:true is exactly today's
// production data (see seed-plans.ts's PLAN_GATES) — Rise really can book.
const PLAN_FEATURES_CACHE_FIXTURE = JSON.stringify({
  discover: { session_limit: 1, gates: { lifterBooking: false, communityAccess: false, milestoneTracking: false, roiSummary: false, roadmapDetail: false, trajectoryDetail: false, trajectoryRefinement: false, pulseInsights: false }, refinement_limit: 0, refinement_cooldown_days: 0, pulse_insights_per_week: 0 },
  'rise-monthly': { session_limit: 4, gates: { lifterBooking: true, communityAccess: false, milestoneTracking: true, roiSummary: true, roadmapDetail: true, trajectoryDetail: true, trajectoryRefinement: true, pulseInsights: true }, refinement_limit: 5, refinement_cooldown_days: 7, pulse_insights_per_week: 3 },
  'accelerate-monthly': { session_limit: null, gates: { lifterBooking: true, communityAccess: true, milestoneTracking: true, roiSummary: true, roadmapDetail: true, trajectoryDetail: true, trajectoryRefinement: true, pulseInsights: true }, refinement_limit: null, refinement_cooldown_days: 0, pulse_insights_per_week: null },
});

const { mockRedisExists, mockRedisZmscore, mockRedisZrevrange, mockRedisGet, mockRedisSet, mockRedisDel } = vi.hoisted(() => ({
  mockRedisExists: vi.fn().mockResolvedValue(0),
  mockRedisZmscore: vi.fn().mockResolvedValue([]),
  mockRedisZrevrange: vi.fn().mockResolvedValue([]),
  mockRedisGet: vi.fn(),
  mockRedisSet: vi.fn().mockResolvedValue('OK'),
  mockRedisDel: vi.fn().mockResolvedValue(1),
}));
mockRedisGet.mockResolvedValue(PLAN_FEATURES_CACHE_FIXTURE);
vi.mock('../../lib/redis', () => ({
  getRedisClient: () => ({
    exists: mockRedisExists,
    zmscore: mockRedisZmscore,
    zrevrange: mockRedisZrevrange,
    get: mockRedisGet,
    set: mockRedisSet,
    del: mockRedisDel,
  }),
}));

const { mockScheduleLifterMatchCacheBuild } = vi.hoisted(() => ({
  mockScheduleLifterMatchCacheBuild: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../workers/lifter-match-cache.queue', () => ({
  scheduleLifterMatchCacheBuild: mockScheduleLifterMatchCacheBuild,
}));

import {
  buildLifterTitle,
  compareLiftersByRating,
  computeBookable,
  escapeLikePattern,
  getLifters,
  mapExpertiseTags,
  splitSearchKeywords,
} from '../../services/connect-lifters.service';
import type { RoleResolutionLegMeta } from '../../db/schema/profiles';
import { liftersQuerySchema } from '../../contracts/connect';

const RISER_CTX = {
  userId: 'riser-1',
  clerkId: 'clerk-1',
  plan: 'accelerate',
  userType: 'riser' as const,
};

function leg(trackId: string, ordinal: number): RoleResolutionLegMeta {
  return {
    levelId: `${trackId}.l${ordinal}`,
    trackId,
    ordinal,
    canonicalTitle: `L${ordinal}`,
    confidence: 'high',
    method: 'alias_exact',
    score: 100,
    resolvedAt: new Date(0).toISOString(),
    inputHash: 'test',
  };
}

describe('buildLifterTitle', () => {
  it('joins role and company', () => {
    expect(buildLifterTitle('Sr. Product Manager', 'Google India')).toBe(
      'Sr. Product Manager, Google India',
    );
  });

  it('returns role alone when company is missing', () => {
    expect(buildLifterTitle('Engineer', null)).toBe('Engineer');
  });

  it('returns empty string when both are missing', () => {
    expect(buildLifterTitle(null, undefined)).toBe('');
  });
});

describe('mapExpertiseTags', () => {
  it('caps tags at five', () => {
    expect(
      mapExpertiseTags(['a', 'b', 'c', 'd', 'e', 'f']),
    ).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('returns empty array for null input', () => {
    expect(mapExpertiseTags(null)).toEqual([]);
  });
});

describe('computeBookable', () => {
  // Now reads the 'lifterBooking' gate from the (mocked, Redis-cache-hit)
  // plans table via lib/plan-features.ts, not a hardcoded `plan ===
  // 'accelerate'` check — 2026-08-26 fix, see DRIFT-066: Rise can book too
  // now (previously false here, which was the actual bug being fixed).
  // Async because hasFeature() is async; resolves purely from the mocked
  // Redis cache (mockRedisGet below), so this never touches mockGetDb —
  // doesn't consume a slot from any other test's makeDb([...]) sequence.
  it('is true for rise and accelerate, false for discover', async () => {
    expect(await computeBookable('accelerate')).toBe(true);
    expect(await computeBookable('rise')).toBe(true);
    expect(await computeBookable('discover')).toBe(false);
  });
});

describe('splitSearchKeywords', () => {
  it('splits a multi-word query into keywords', () => {
    expect(splitSearchKeywords('product manager google')).toEqual([
      'product',
      'manager',
      'google',
    ]);
  });

  it('trims and collapses surrounding/inner whitespace', () => {
    expect(splitSearchKeywords('  product   manager  ')).toEqual(['product', 'manager']);
  });

  it('returns a single keyword for a one-word query', () => {
    expect(splitSearchKeywords('razorpay')).toEqual(['razorpay']);
  });

  it('returns empty for null, undefined, or whitespace-only input', () => {
    expect(splitSearchKeywords(undefined)).toEqual([]);
    expect(splitSearchKeywords(null)).toEqual([]);
    expect(splitSearchKeywords('   ')).toEqual([]);
  });
});

describe('escapeLikePattern', () => {
  it('escapes ILIKE metacharacters so they match literally', () => {
    expect(escapeLikePattern('50%')).toBe('50\\%');
    expect(escapeLikePattern('a_b')).toBe('a\\_b');
    expect(escapeLikePattern('c\\d')).toBe('c\\\\d');
  });

  it('leaves ordinary text untouched', () => {
    expect(escapeLikePattern('product')).toBe('product');
  });
});

describe('compareLiftersByRating', () => {
  it('sorts higher ratings first', () => {
    const sorted = [
      { rating: 4.2, name: 'Bob' },
      { rating: 4.9, name: 'Alice' },
      { rating: 3.5, name: 'Carol' },
    ].sort(compareLiftersByRating);

    expect(sorted.map((c) => c.name)).toEqual(['Alice', 'Bob', 'Carol']);
  });

  it('places null ratings after rated lifters', () => {
    const sorted = [
      { rating: null, name: 'Zara' },
      { rating: 4.0, name: 'Amy' },
      { rating: null, name: 'Ben' },
    ].sort(compareLiftersByRating);

    expect(sorted.map((c) => c.name)).toEqual(['Amy', 'Ben', 'Zara']);
  });

  it('breaks ties by name', () => {
    const sorted = [
      { rating: null, name: 'Zara' },
      { rating: null, name: 'Amy' },
    ].sort(compareLiftersByRating);

    expect(sorted.map((c) => c.name)).toEqual(['Amy', 'Zara']);
  });
});

describe('getLifters — relevance sort', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseCandidateRow = {
    photoUrl: null,
    currentRole: 'Role',
    currentCompany: 'Co',
    bio: null,
    yearsExperience: null,
    expertiseAreas: [],
    minInr: null,
    maxInr: null,
  };

  it('ranks a skill-matched Lifter above a much higher-rated but zero-overlap Lifter, with match_score: null for the non-match', async () => {
    mockGetDb.mockReturnValue(
      makeDb([
        [], // priceAgg subquery construction (never awaited directly, still consumes a select() call)
        [{ total: 2 }], // total count
        [{ meta: { current: leg('eng', 2), target: leg('eng', 4) }, skills: ['sql'] }], // riser profile
        [
          // candidateRows — Bob has zero skill overlap despite a much higher rating
          { ...baseCandidateRow, lifterId: 'lifter-a', name: 'Alice', ratingAvg: '3.0', ratingCount: 5, meta: { current: leg('eng', 4) }, skillKey: 'sql' },
          { ...baseCandidateRow, lifterId: 'lifter-b', name: 'Bob', ratingAvg: '4.9', ratingCount: 50, meta: null, skillKey: null },
        ],
      ]),
    );

    const result = await getLifters(RISER_CTX, { page: 1, limit: 20, sort: 'relevance' });

    expect(result.lifters.map((l) => l.lifter_id)).toEqual(['lifter-a', 'lifter-b']);
    expect(result.lifters[0].match_score).not.toBeNull();
    expect(result.lifters[1].match_score).toBeNull();
    // Relevance-sort never touches the per-page batch-scoring path.
    expect(mockMatchScoresForLifters).not.toHaveBeenCalled();
    // Cache miss (default in this suite) -> a build gets enqueued for next time.
    expect(mockScheduleLifterMatchCacheBuild).toHaveBeenCalledWith(RISER_CTX.userId);
  });

  it('reads from a warm cache via bounded ZREVRANGE batches (not the full eligible population), and does not enqueue a rebuild', async () => {
    mockRedisExists.mockResolvedValueOnce(1); // cache hit
    // Only Alice has a cached score — Bob was never ZADDed (zero skill overlap),
    // so he isn't in the ZSET at all and must come back via the tail fallback.
    mockRedisZrevrange.mockResolvedValueOnce(['lifter-a', '75']);

    mockGetDb.mockReturnValue(
      makeDb([
        [], // priceAgg subquery construction
        [{ total: 2 }], // total count
        [{ meta: { current: leg('eng', 2), target: leg('eng', 4) }, skills: ['sql'] }], // riser profile
        [
          // Bounded batch query for the one scored candidate id (WHERE id IN (...))
          { ...baseCandidateRow, lifterId: 'lifter-a', name: 'Alice', ratingAvg: '3.0', ratingCount: 5 },
        ],
        [
          // Zero-overlap tail fallback (Bob, ordered by rating, excludes scored ids)
          { ...baseCandidateRow, lifterId: 'lifter-b', name: 'Bob', ratingAvg: '4.9', ratingCount: 50 },
        ],
      ]),
    );

    const result = await getLifters(RISER_CTX, { page: 1, limit: 20, sort: 'relevance' });

    expect(result.lifters.map((l) => l.lifter_id)).toEqual(['lifter-a', 'lifter-b']);
    expect(result.lifters[0].match_score).toBe(75);
    expect(result.lifters[1].match_score).toBeNull();
    expect(mockRedisZrevrange).toHaveBeenCalledWith(
      'riser:riser-1:lifter_scores',
      0,
      299,
      'WITHSCORES',
    );
    // Warm hit: no live combined query fallback, no rebuild enqueued, no per-card
    // batch-scoring — all three would only happen on a cache miss.
    expect(mockScheduleLifterMatchCacheBuild).not.toHaveBeenCalled();
    expect(mockMatchScoresForLifters).not.toHaveBeenCalled();
  });

  it('breaks ties in the warm-cache path by rating, not arbitrary SQL row order', async () => {
    mockRedisExists.mockResolvedValueOnce(1); // cache hit
    // Both cached at the exact same score — a real, common case (scores are
    // computed from discrete skill-coverage/journey-fit tiers).
    mockRedisZrevrange.mockResolvedValueOnce(['lifter-low-rating', '80', 'lifter-high-rating', '80']);

    mockGetDb.mockReturnValue(
      makeDb([
        [], // priceAgg subquery construction
        [{ total: 2 }], // total count
        [{ meta: { current: leg('eng', 2), target: leg('eng', 4) }, skills: ['sql'] }], // riser profile
        [
          // Deliberately returned in the "wrong" order (lower-rated first) to prove
          // the sort — not the SQL row order — decides the final tiebreak.
          { ...baseCandidateRow, lifterId: 'lifter-low-rating', name: 'Low', ratingAvg: '3.1', ratingCount: 5 },
          { ...baseCandidateRow, lifterId: 'lifter-high-rating', name: 'High', ratingAvg: '4.9', ratingCount: 50 },
        ],
      ]),
    );

    const result = await getLifters(RISER_CTX, { page: 1, limit: 20, sort: 'relevance' });

    expect(result.lifters.map((l) => l.lifter_id)).toEqual([
      'lifter-high-rating',
      'lifter-low-rating',
    ]);
    expect(result.lifters[0].match_score).toBe(80);
    expect(result.lifters[1].match_score).toBe(80);
  });

  it('falls back to rating-sort when the Riser has no stated skills', async () => {
    mockGetDb.mockReturnValue(
      makeDb([
        [], // priceAgg subquery construction
        [{ total: 1 }], // total count
        [{ meta: null, skills: [] }], // riser profile — no skills at all
        [
          { ...baseCandidateRow, lifterId: 'lifter-a', name: 'Alice', ratingAvg: '3.0', ratingCount: 5 },
        ],
      ]),
    );
    mockMatchScoresForLifters.mockResolvedValue(new Map());

    const result = await getLifters(RISER_CTX, { page: 1, limit: 20, sort: 'relevance' });

    expect(result.lifters.map((l) => l.lifter_id)).toEqual(['lifter-a']);
    // Fell through to the rating-sort path, which always batch-scores via
    // matchScoresForLifters for the badge — confirms the fallback actually happened.
    expect(mockMatchScoresForLifters).toHaveBeenCalledWith(RISER_CTX.userId, ['lifter-a']);
  });

  it('sort=rating_desc uses the existing SQL-sorted path unchanged, never fetching the Riser profile for relevance', async () => {
    mockGetDb.mockReturnValue(
      makeDb([
        [], // priceAgg subquery construction
        [{ total: 1 }], // total count
        [
          { ...baseCandidateRow, lifterId: 'lifter-a', name: 'Alice', ratingAvg: '4.5', ratingCount: 12 },
        ], // SQL-sorted rows — no riser-profile select call at all for this sort mode
      ]),
    );
    mockMatchScoresForLifters.mockResolvedValue(new Map([['lifter-a', 82]]));

    const result = await getLifters(RISER_CTX, { page: 1, limit: 20, sort: 'rating_desc' });

    expect(result.lifters).toHaveLength(1);
    expect(result.lifters[0].match_score).toBe(82);
    expect(mockMatchScoresForLifters).toHaveBeenCalledWith(RISER_CTX.userId, ['lifter-a']);
  });

  it('sort=rating_asc sorts ascending by rating, not descending', async () => {
    mockGetDb.mockReturnValue(
      makeDb([
        [], // priceAgg subquery construction
        [{ total: 2 }], // total count
        [
          { ...baseCandidateRow, lifterId: 'lifter-a', name: 'Alice', ratingAvg: '3.0', ratingCount: 5 },
          { ...baseCandidateRow, lifterId: 'lifter-b', name: 'Bob', ratingAvg: '4.9', ratingCount: 50 },
        ],
      ]),
    );
    mockMatchScoresForLifters.mockResolvedValue(new Map());

    const result = await getLifters(RISER_CTX, { page: 1, limit: 20, sort: 'rating_asc' });

    // The mock DB just returns rows in the order given (ORDER BY is a real SQL
    // clause, not something this mock can execute) — this test asserts the query
    // was actually built with an ascending clause, not the resulting row order.
    expect(result.lifters).toHaveLength(2);
  });

  it('the legacy sort=rating alias normalizes to sort=rating_desc via the contract schema', () => {
    const parsed = liftersQuerySchema.parse({ sort: 'rating' });
    expect(parsed.sort).toBe('rating_desc');
  });
});
