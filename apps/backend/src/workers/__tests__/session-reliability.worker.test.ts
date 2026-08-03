import { describe, expect, it, vi, beforeEach } from 'vitest';

const SESSION_ID = '660e8400-e29b-41d4-a716-446655440001';
const RISER_ID = '550e8400-e29b-41d4-a716-446655440001';
const LIFTER_ID = '550e8400-e29b-41d4-a716-446655440002';

// scheduled 09:00, 60min duration -> canJoinUntil = 09:00 + 60min + 10min (JOIN_LATE_MS) = 10:10.
const SCHEDULED_AT = new Date('2026-07-06T09:00:00Z');
const WINDOW_STILL_OPEN = new Date('2026-07-06T09:30:00Z');
const WINDOW_CLOSED = new Date('2026-07-06T10:11:00Z');

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    session: {
      id: SESSION_ID,
      riser_id: RISER_ID,
      lifter_id: LIFTER_ID,
      status: 'SCHEDULED',
      scheduled_at: SCHEDULED_AT,
      riser_joined_at: null,
      lifter_joined_at: null,
      ...overrides,
    },
    durationMinutes: 60,
  };
}

let selectRows: unknown[] = [];
const selectWhere = vi.fn(() => Promise.resolve(selectRows));
const leftJoin = vi.fn(() => ({ where: selectWhere }));
const from = vi.fn(() => ({ leftJoin }));
const select = vi.fn(() => ({ from }));

const returning = vi.fn();
const updateWhere = vi.fn(() => ({ returning }));
const set = vi.fn(() => ({ where: updateWhere }));
const update = vi.fn(() => ({ set }));

const insertValues = vi.fn();
const insert = vi.fn(() => ({ values: insertValues }));

vi.mock('../../db', () => ({
  getDb: () => ({ select, update, insert }),
}));

const refreshReputationScore = vi.fn().mockResolvedValue(undefined);
vi.mock('../../services/reputation.service', () => ({
  refreshReputationScore: (...args: unknown[]) => refreshReputationScore(...args),
}));

import { runSessionReliabilitySweep } from '../session-reliability.worker';

describe('session-reliability.worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectRows = [];
    returning.mockResolvedValue([{ id: SESSION_ID }]);
  });

  it('skips a session whose join window is still open', async () => {
    selectRows = [sessionRow()];

    const result = await runSessionReliabilitySweep(WINDOW_STILL_OPEN);

    expect(update).not.toHaveBeenCalled();
    expect(result).toEqual({ scanned: 1, noShow: 0, expired: 0 });
  });

  it('expires a session neither party joined, with no reliability event', async () => {
    selectRows = [sessionRow()];

    const result = await runSessionReliabilitySweep(WINDOW_CLOSED);

    expect(set).toHaveBeenCalledWith({ status: 'EXPIRED' });
    expect(insert).not.toHaveBeenCalled();
    expect(result).toEqual({ scanned: 1, noShow: 0, expired: 1 });
  });

  it('marks NO_SHOW against the lifter when only the riser joined', async () => {
    selectRows = [sessionRow({ riser_joined_at: new Date('2026-07-06T09:01:00Z') })];

    const result = await runSessionReliabilitySweep(WINDOW_CLOSED);

    expect(set).toHaveBeenCalledWith({ status: 'NO_SHOW' });
    expect(insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ session_id: SESSION_ID, user_id: LIFTER_ID, role: 'lifter', event_type: 'no_show' }),
    );
    expect(refreshReputationScore).toHaveBeenCalledWith(LIFTER_ID, 'lifter');
    expect(result).toEqual({ scanned: 1, noShow: 1, expired: 0 });
  });

  it('marks NO_SHOW against the riser when only the lifter joined', async () => {
    selectRows = [sessionRow({ lifter_joined_at: new Date('2026-07-06T09:01:00Z') })];

    await runSessionReliabilitySweep(WINDOW_CLOSED);

    expect(insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: RISER_ID, role: 'riser', event_type: 'no_show' }),
    );
    expect(refreshReputationScore).toHaveBeenCalledWith(RISER_ID, 'riser');
  });

  it('skips defensively when both parties somehow already joined', async () => {
    selectRows = [
      sessionRow({
        riser_joined_at: new Date('2026-07-06T09:01:00Z'),
        lifter_joined_at: new Date('2026-07-06T09:02:00Z'),
      }),
    ];

    const result = await runSessionReliabilitySweep(WINDOW_CLOSED);

    expect(update).not.toHaveBeenCalled();
    expect(result).toEqual({ scanned: 1, noShow: 0, expired: 0 });
  });

  it('is idempotent — a session another process already settled is not double-processed', async () => {
    selectRows = [sessionRow()];
    returning.mockResolvedValue([]); // status !== 'SCHEDULED' anymore, update matched nothing

    const result = await runSessionReliabilitySweep(WINDOW_CLOSED);

    expect(insert).not.toHaveBeenCalled();
    expect(result).toEqual({ scanned: 1, noShow: 0, expired: 0 });
  });
});
