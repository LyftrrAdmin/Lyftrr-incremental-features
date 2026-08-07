import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { RoleResolutionLegMeta } from '../../db/schema/profiles';
import {
  computeJourneyFit,
  scoreLifterWithinTier,
} from '../../services/lifter-match.utils';

// Minimal chainable query-builder mock — `.from().where().limit()` all return the
// same chain object regardless of order/count, and awaiting it resolves to `rows`.
// Mirrors the pattern already used in __tests__/connect/lifters.service.test.ts.
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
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

const { mockDel, mockZadd, mockExpire } = vi.hoisted(() => ({
  mockDel: vi.fn().mockResolvedValue(undefined),
  mockZadd: vi.fn().mockResolvedValue(undefined),
  mockExpire: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../lib/redis', () => ({
  getRedisClient: () => ({ del: mockDel, zadd: mockZadd, expire: mockExpire }),
}));

// Imported after the mocks above so buildRiserMatchCache picks up the mocked
// getDb/getRedisClient, not the real implementations.
import {
  buildRiserMatchCache,
  matchDetailForLifter,
  riserMatchCacheKey,
} from '../../services/lifter-match.service';
import {
  RISER_MATCH_CACHE_MAX_ENTRIES,
  RISER_MATCH_CACHE_TTL_SECONDS,
} from '@lyftrr/constants';

const leg = (
  levelId: string,
  trackId: string,
  ordinal: number,
): RoleResolutionLegMeta => ({
  levelId,
  trackId,
  ordinal,
  canonicalTitle: levelId,
  confidence: 'high',
  method: 'alias_exact',
  score: 100,
  resolvedAt: new Date().toISOString(),
  inputHash: 'abc',
});

describe('lifter-match.service', () => {
  it('prefers lifter who reached target track and ordinal', () => {
    const riserCurrent = leg('product_ic_eng.sde_2', 'product_ic_eng', 2);
    const riserTarget = leg('product_ic_eng.sde_3', 'product_ic_eng', 3);
    const staff = leg('product_ic_eng.sde_3', 'product_ic_eng', 3);
    const fit = computeJourneyFit(staff, {
      riserCurrent,
      riserTarget,
      neededSkillKeys: ['system_design'],
    });
    expect(fit).toBe(1.0);
  });

  it('scores within tier using skill and journey weights', () => {
    const score = scoreLifterWithinTier(2, 2, 1.0, null, null);
    expect(score).toBeGreaterThan(50);
    expect(score).toBeLessThanOrEqual(100);
  });
});

describe('buildRiserMatchCache', () => {
  const RISER_ID = 'riser-1';
  const NEEDED_SKILLS = ['s1', 's2', 's3', 's4', 's5'];
  const MAX_ENTRIES = RISER_MATCH_CACHE_MAX_ENTRIES;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('caches only the top N scored candidates by score, and sets a TTL', async () => {
    // 500 "low" candidates (cover 1 of 5 needed skills) + 5 "high" candidates
    // (cover all 5) = 505 total, 5 more than MAX_ENTRIES. Since the 5 high-scored
    // candidates strictly outscore every low one (more skill coverage, identical
    // journey fit — no trackId/ordinal on any of them), the top-500 cap must keep
    // all 5 highs and drop exactly 5 lows.
    const lows = Array.from({ length: MAX_ENTRIES }, (_, i) => ({
      lifterId: `low-${i}`,
      skillKeys: ['s1'],
      trackId: null,
      ordinal: null,
    }));
    const highs = Array.from({ length: 5 }, (_, i) => ({
      lifterId: `high-${i}`,
      skillKeys: [...NEEDED_SKILLS],
      trackId: null,
      ordinal: null,
    }));

    mockGetDb.mockReturnValue(
      makeDb([
        [{ meta: null, skills: NEEDED_SKILLS }], // riser profile
        [...lows, ...highs], // lifter_match_index candidates
      ]),
    );

    const scoredCount = await buildRiserMatchCache(RISER_ID);

    expect(scoredCount).toBe(MAX_ENTRIES);
    expect(mockZadd).toHaveBeenCalledTimes(1);
    const zaddArgs = mockZadd.mock.calls[0].slice(1); // drop the cacheKey argument
    expect(zaddArgs).toHaveLength(MAX_ENTRIES * 2); // [score, id, score, id, ...]

    const cachedIds = new Set<string>();
    for (let i = 1; i < zaddArgs.length; i += 2) cachedIds.add(zaddArgs[i] as string);

    // All 5 high-scored candidates must survive the cap.
    for (const h of highs) expect(cachedIds.has(h.lifterId)).toBe(true);
    // Exactly 5 low-scored candidates must have been dropped (505 - 500 = 5).
    const survivingLows = lows.filter((l) => cachedIds.has(l.lifterId));
    expect(survivingLows).toHaveLength(MAX_ENTRIES - 5);

    expect(mockExpire).toHaveBeenCalledWith(
      riserMatchCacheKey(RISER_ID),
      RISER_MATCH_CACHE_TTL_SECONDS,
    );
  });

  it('does not set a TTL when the Riser has no matching candidates', async () => {
    mockGetDb.mockReturnValue(
      makeDb([
        [{ meta: null, skills: NEEDED_SKILLS }], // riser profile
        [], // no candidates share any needed skill
      ]),
    );

    const scoredCount = await buildRiserMatchCache(RISER_ID);

    expect(scoredCount).toBe(0);
    expect(mockZadd).not.toHaveBeenCalled();
    expect(mockExpire).not.toHaveBeenCalled();
    expect(mockDel).toHaveBeenCalledWith(riserMatchCacheKey(RISER_ID));
  });
});

describe('matchDetailForLifter', () => {
  const RISER_ID = 'riser-1';
  const LIFTER_ID = 'lifter-1';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when the Riser has no profile row', async () => {
    mockGetDb.mockReturnValue(makeDb([[]]));
    expect(await matchDetailForLifter(RISER_ID, LIFTER_ID)).toBeNull();
  });

  it('returns null when the Riser has no stated skills', async () => {
    mockGetDb.mockReturnValue(makeDb([[{ meta: null, skills: [] }]]));
    expect(await matchDetailForLifter(RISER_ID, LIFTER_ID)).toBeNull();
  });

  it('returns null when this Lifter covers none of the needed skills', async () => {
    mockGetDb.mockReturnValue(
      makeDb([
        [{ meta: null, skills: ['sql', 'data_analysis'] }], // riser profile
        [], // no matching lifter_skills rows for this lifter
      ]),
    );
    expect(await matchDetailForLifter(RISER_ID, LIFTER_ID)).toBeNull();
  });

  it('returns real score/coveredSkills/journeyFit/title when there is overlap', async () => {
    const riserCurrent = leg('product_ic_eng.sde_2', 'product_ic_eng', 2);
    const riserTarget = leg('product_ic_eng.sde_3', 'product_ic_eng', 3);
    const lifterLeg = leg('product_ic_eng.sde_3', 'product_ic_eng', 3);
    mockGetDb.mockReturnValue(
      makeDb([
        [{ meta: { current: riserCurrent, target: riserTarget }, skills: ['sql', 'data_analysis'] }],
        [
          {
            skillKey: 'sql',
            meta: { current: lifterLeg },
            ratingAvg: '4.5',
            reliabilityScore: 90,
          },
        ],
      ]),
    );

    const detail = await matchDetailForLifter(RISER_ID, LIFTER_ID);

    expect(detail).not.toBeNull();
    expect(detail!.coveredSkills).toEqual(['sql']);
    expect(detail!.neededCount).toBe(2);
    expect(detail!.journeyFit).toBe(1.0); // lifter reached the riser's target level
    expect(detail!.lifterCurrentTitle).toBe('product_ic_eng.sde_3');
    expect(detail!.score).toBeGreaterThan(0);
    expect(detail!.score).toBeLessThanOrEqual(100);
  });
});
