import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.hoisted(() => {
  process.env['DATABASE_URL'] ??=
    'postgresql://postgres:postgres@127.0.0.1:5432/lyftrr';
  process.env['REDIS_URL'] ??= 'redis://127.0.0.1:6379';
  process.env['NODE_ENV'] ??= 'test';
});

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));
vi.mock('../../db', () => ({ getDb: mockGetDb }));

import {
  ACTION_DETAIL_MAX_LEN,
  ACTION_GAIN_MAX_LEN,
  MAX_ACTION_DETAILS,
  coerceActionDetails,
  coerceActionGain,
  countActivitiesForMilestone,
  insertActivitiesForMilestone,
} from '../../services/trajectory-activity-rollup';

type Inserted = Record<string, unknown>;

/**
 * Minimal db double. `select().from().where()` answers
 * `filterKnownSkillKeys`, `insert().values()` records what would be written.
 */
function makeDb(knownKeys: string[]) {
  const inserted: Inserted[] = [];
  const db = {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(knownKeys.map((key) => ({ key }))),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn((row: Inserted) => {
        inserted.push(row);
        return Promise.resolve();
      }),
    }),
  };
  return { db, inserted };
}

function taggedRow(i: number, over: Partial<Inserted> = {}) {
  return {
    action: `Publish artefact ${i}`,
    skillKey: 'python',
    details: [{ text: `Detail ${i}a` }, { text: `Detail ${i}b` }],
    gain: `Payoff ${i}`,
    ...over,
  };
}

describe('insertActivitiesForMilestone — row count and structure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('turns a 6-row tagged payload into 6 activity rows', async () => {
    // The regression check the whole spec hangs on: the generator's cap of 2
    // is what starved this table, so a 6-row milestone must persist 6 rows.
    // With 6 rows, one tick moves completion by round(1/6*100) = 17%, not 50%.
    const { db, inserted } = makeDb(['python']);
    mockGetDb.mockReturnValue(db);
    const tagged = [1, 2, 3, 4, 5, 6].map((i) => taggedRow(i));

    const count = await insertActivitiesForMilestone(
      'traj-1',
      'ms-1',
      tagged,
      new Map(),
    );

    expect(count).toBe(6);
    expect(inserted).toHaveLength(6);
    expect(inserted.map((r) => r['activity_order'])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(Math.round((1 / inserted.length) * 100)).toBe(17);
  });

  it('persists details and gain, and detail lines never become rows', async () => {
    const { db, inserted } = makeDb(['python']);
    mockGetDb.mockReturnValue(db);

    await insertActivitiesForMilestone(
      'traj-1',
      'ms-1',
      [taggedRow(1)],
      new Map(),
    );

    // One row, two detail lines on it — not three rows.
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.['details']).toEqual(['Detail 1a', 'Detail 1b']);
    expect(inserted[0]?.['gain']).toBe('Payoff 1');
  });

  it('accepts detail lines as plain strings as well as { text } objects', async () => {
    const { db, inserted } = makeDb(['python']);
    mockGetDb.mockReturnValue(db);

    await insertActivitiesForMilestone(
      'traj-1',
      'ms-1',
      [taggedRow(1, { details: ['Ranked list of findings', 'Before metrics'] })],
      new Map(),
    );

    expect(inserted[0]?.['details']).toEqual([
      'Ranked list of findings',
      'Before metrics',
    ]);
  });

  it('defaults a legacy row with neither field to [] and null', async () => {
    const { db, inserted } = makeDb(['python']);
    mockGetDb.mockReturnValue(db);

    await insertActivitiesForMilestone(
      'traj-1',
      'ms-1',
      [{ action: 'Publish the report', skillKey: 'python' }],
      new Map(),
    );

    expect(inserted[0]?.['details']).toEqual([]);
    expect(inserted[0]?.['gain']).toBeNull();
  });
});

describe('insertActivitiesForMilestone — the silent row-count collapse', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it('logs when rows are dropped for an unknown skill_key', async () => {
    // `skill_key` has an FK to `skills`, so a row naming a key the taxonomy
    // does not have is dropped here. It is the last of three places a
    // milestone's row count can silently collapse.
    const { db, inserted } = makeDb(['python']);
    mockGetDb.mockReturnValue(db);
    const tagged = [
      taggedRow(1),
      taggedRow(2, { skillKey: 'not_a_real_skill' }),
      taggedRow(3),
    ];

    const count = await insertActivitiesForMilestone(
      'traj-1',
      'ms-1',
      tagged,
      new Map(),
    );

    expect(count).toBe(2);
    expect(inserted).toHaveLength(2);
    expect(warn).toHaveBeenCalledOnce();
    const message = warn.mock.calls[0]?.join(' ') ?? '';
    expect(message).toContain('unknown skill_key');
    expect(message).toContain('"tagged":3');
    expect(message).toContain('"inserted":2');
    // No row text in the log line.
    expect(message).not.toContain('Publish artefact');
  });

  it('stays quiet when every row persists', async () => {
    const { db } = makeDb(['python']);
    mockGetDb.mockReturnValue(db);

    await insertActivitiesForMilestone(
      'traj-1',
      'ms-1',
      [taggedRow(1)],
      new Map(),
    );

    expect(warn).not.toHaveBeenCalled();
  });
});

describe('detail and gain coercion', () => {
  it('caps the number of detail lines', () => {
    const many = Array.from({ length: 9 }, (_, i) => `Detail ${i}`);
    expect(coerceActionDetails(many)).toHaveLength(MAX_ACTION_DETAILS);
  });

  it('caps each detail line and the gain line', () => {
    expect(coerceActionDetails([{ text: 'x'.repeat(400) }])[0]).toHaveLength(
      ACTION_DETAIL_MAX_LEN,
    );
    expect(coerceActionGain('y'.repeat(400))).toHaveLength(ACTION_GAIN_MAX_LEN);
  });

  it('drops blanks and rubbish rather than persisting them', () => {
    expect(coerceActionDetails(['  ', { text: '' }, { nope: 1 }, 7])).toEqual([]);
    expect(coerceActionDetails('not an array')).toEqual([]);
    expect(coerceActionGain('   ')).toBeNull();
    expect(coerceActionGain(undefined)).toBeNull();
    expect(coerceActionGain(42)).toBeNull();
  });
});
