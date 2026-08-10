import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

// Minimal chainable query-builder mock, same pattern as
// __tests__/role-resolution/lifter-match.test.ts.
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

function makeDb(selects: unknown[][]) {
  let i = 0;
  const select = vi.fn(() => selectChain(selects[i++] ?? []));
  const onConflictDoNothing = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn(() => ({ onConflictDoNothing }));
  const insert = vi.fn(() => ({ values }));
  return { select, insert, __insertValues: values, __onConflictDoNothing: onConflictDoNothing };
}

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));
vi.mock('../../db', () => ({ getDb: mockGetDb }));

vi.mock('../../config', () => ({
  config: {
    AI_SERVICE_URL: 'https://ai.internal.test',
    AI_INTERNAL_API_KEY: 'test-key',
  },
}));

import { maybeGeneratePulseInsight } from '../../services/pulse.service';

const TIMEZONE_ROW = [{ timezone: 'Asia/Kolkata' }];

const CARDS = {
  trajectoryProgress: null,
  upcomingSessions: [],
};

describe('maybeGeneratePulseInsight', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-10T10:00:00.000Z')); // ~15:30 IST
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('never generates for the discover plan', async () => {
    await maybeGeneratePulseInsight('user-1', 'discover', null, CARDS);
    expect(mockGetDb).not.toHaveBeenCalled();
  });

  it('skips when an insight was already generated today', async () => {
    mockGetDb.mockReturnValue(makeDb([TIMEZONE_ROW]));
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await maybeGeneratePulseInsight(
      'user-1',
      'rise',
      { day_key: '2026-08-10' } as never,
      CARDS,
    );

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('skips generation once the weekly cap is hit', async () => {
    const db = makeDb([
      TIMEZONE_ROW, // loadUserTimezone
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }], // 3 rows in trailing 7 days — rise cap is 3
    ]);
    mockGetDb.mockReturnValue(db);
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await maybeGeneratePulseInsight('user-1', 'rise', null, CARDS);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('never writes a row when the AI response is malformed', async () => {
    const db = makeDb([
      TIMEZONE_ROW, // loadUserTimezone
      [], // weekly count — under cap
      [], // careerTrajectories lookup (none) — skillGaps stays empty
    ]);
    mockGetDb.mockReturnValue(db);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ insights: [] }), // empty — malformed for our purposes
      }),
    );

    await maybeGeneratePulseInsight('user-1', 'rise', null, CARDS);

    expect(db.insert).not.toHaveBeenCalled();
  });

  it('persists a real generated insight on a successful AI call', async () => {
    const db = makeDb([
      TIMEZONE_ROW, // loadUserTimezone
      [], // weekly count — under cap
      [], // careerTrajectories lookup (none)
    ]);
    mockGetDb.mockReturnValue(db);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          insights: [
            {
              insightType: 'next_step_guidance',
              triggeringEventId: 'evt-1',
              content: {
                title: 'Keep going',
                description: 'You are on track.',
                rationale: 'real progress signal',
                ctaUrl: '/rise',
                ctaLabel: 'View roadmap',
              },
            },
          ],
        }),
      }),
    );

    await maybeGeneratePulseInsight('user-1', 'rise', null, CARDS);

    expect(db.insert).toHaveBeenCalled();
    expect(db.__insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        insight_type: 'next_step_guidance',
        title: 'Keep going',
        day_key: '2026-08-10',
      }),
    );
  });
});
