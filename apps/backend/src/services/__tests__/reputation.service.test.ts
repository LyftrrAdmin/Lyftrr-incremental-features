import { describe, expect, it, vi, beforeEach } from 'vitest';

const USER_ID = '550e8400-e29b-41d4-a716-446655440001';

const DEFAULT_CONFIG_ROW = {
  id: '990e8400-e29b-41d4-a716-446655440099',
  no_show_penalty: 25,
  late_join_penalty: 10,
  cancellation_penalty: 15,
  reliability_weight_pct: 60,
  min_sessions_for_score: 3,
  updated_at: new Date('2026-07-01T00:00:00Z'),
};

// Thenable chain so `await db.select(...).from(...).where(...)` resolves to
// `rows` regardless of further chain methods (groupBy/limit).
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    groupBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

/** Each successive `select()` call consumes the next entry of `selects`, in call order. */
function makeDb(selects: unknown[][]) {
  let i = 0;
  const select = vi.fn(() => selectChain(selects[i++] ?? []));
  const updateWhere = vi.fn().mockResolvedValue(undefined);
  const set = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set }));
  return { select, update, set, updateWhere };
}

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));
vi.mock('../../db', () => ({ getDb: mockGetDb }));

import { computeReputationScore, refreshReputationScore } from '../reputation.service';

describe('reputation.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('computeReputationScore', () => {
    it('returns insufficient_data below the configured minimum session count', async () => {
      mockGetDb.mockReturnValue(
        makeDb([
          [DEFAULT_CONFIG_ROW],
          [{ sessionsCounted: 2 }],
        ]),
      );

      const result = await computeReputationScore(USER_ID, 'lifter');
      expect(result).toEqual({
        score: null,
        status: 'insufficient_data',
        sessions_counted: 2,
        reliability_score: null,
      });
    });

    it('scores 100 with a clean record and no feedback', async () => {
      mockGetDb.mockReturnValue(
        makeDb([
          [DEFAULT_CONFIG_ROW],
          [{ sessionsCounted: 5 }],
          [], // no reliability events
          [{ avgRating: null }], // no feedback
        ]),
      );

      const result = await computeReputationScore(USER_ID, 'lifter');
      expect(result).toEqual({
        score: 100,
        status: 'scored',
        sessions_counted: 5,
        reliability_score: 100,
      });
    });

    it('subtracts penalties per reliability event, floored at 0', async () => {
      mockGetDb.mockReturnValue(
        makeDb([
          [DEFAULT_CONFIG_ROW],
          [{ sessionsCounted: 5 }],
          [
            { eventType: 'no_show', n: 3 }, // 3 * 25 = 75
            { eventType: 'late_join', n: 2 }, // 2 * 10 = 20
          ],
          [{ avgRating: null }],
        ]),
      );

      // 100 - 75 - 20 = 5
      const result = await computeReputationScore(USER_ID, 'lifter');
      expect(result.score).toBe(5);
    });

    it('floors the reliability component at 0, never negative', async () => {
      mockGetDb.mockReturnValue(
        makeDb([
          [DEFAULT_CONFIG_ROW],
          [{ sessionsCounted: 5 }],
          [{ eventType: 'no_show', n: 10 }], // 10 * 25 = 250, way past 100
          [{ avgRating: null }],
        ]),
      );

      const result = await computeReputationScore(USER_ID, 'lifter');
      expect(result.score).toBe(0);
    });

    it('blends reliability and feedback per the configured weight', async () => {
      mockGetDb.mockReturnValue(
        makeDb([
          [DEFAULT_CONFIG_ROW], // reliability_weight_pct: 60
          [{ sessionsCounted: 5 }],
          [{ eventType: 'cancellation', n: 1 }], // reliability = 100 - 15 = 85
          [{ avgRating: '4' }], // feedback = 4/5 * 100 = 80
        ]),
      );

      // 85 * 0.6 + 80 * 0.4 = 51 + 32 = 83
      const result = await computeReputationScore(USER_ID, 'riser');
      expect(result.score).toBe(83);
      expect(result.status).toBe('scored');
    });

    it('uses reliability alone when no feedback has ever been left', async () => {
      mockGetDb.mockReturnValue(
        makeDb([
          [DEFAULT_CONFIG_ROW],
          [{ sessionsCounted: 4 }],
          [{ eventType: 'late_join', n: 1 }], // 100 - 10 = 90
          [{ avgRating: null }],
        ]),
      );

      const result = await computeReputationScore(USER_ID, 'lifter');
      expect(result.score).toBe(90);
    });

    it('falls back to hardcoded defaults if the config row is somehow missing', async () => {
      mockGetDb.mockReturnValue(
        makeDb([
          [], // no config row
          [{ sessionsCounted: 5 }],
          [],
          [{ avgRating: null }],
        ]),
      );

      const result = await computeReputationScore(USER_ID, 'lifter');
      expect(result.score).toBe(100); // clean record, defaults still apply sensibly
    });
  });

  describe('refreshReputationScore', () => {
    it('writes the lifter-role columns for role=lifter', async () => {
      const db = makeDb([
        [DEFAULT_CONFIG_ROW],
        [{ sessionsCounted: 5 }],
        [],
        [{ avgRating: null }],
      ]);
      mockGetDb.mockReturnValue(db);

      await refreshReputationScore(USER_ID, 'lifter');

      expect(db.set).toHaveBeenCalledWith({
        lifter_reputation_score: 100,
        lifter_reputation_status: 'scored',
        lifter_reliability_score: 100,
      });
    });

    it('writes the riser-role columns for role=riser', async () => {
      const db = makeDb([
        [DEFAULT_CONFIG_ROW],
        [{ sessionsCounted: 1 }],
      ]);
      mockGetDb.mockReturnValue(db);

      await refreshReputationScore(USER_ID, 'riser');

      expect(db.set).toHaveBeenCalledWith({
        riser_reputation_score: null,
        riser_reputation_status: 'insufficient_data',
        riser_reliability_score: null,
      });
    });
  });
});
