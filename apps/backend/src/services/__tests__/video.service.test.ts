import { describe, expect, it, vi, beforeEach } from 'vitest';

// ── select() chain — used by the peer_joined branch to load the session row ──
let selectRows: unknown[] = [];
const limit = vi.fn(() => Promise.resolve(selectRows));
const selectWhere = vi.fn(() => ({ limit }));
const from = vi.fn(() => ({ where: selectWhere }));
const select = vi.fn(() => ({ from }));

// ── update() chain — used by both branches ────────────────────────────────────
const returning = vi.fn();
const updateWhere = vi.fn(() => ({ returning }));
const set = vi.fn(() => ({ where: updateWhere }));
const update = vi.fn(() => ({ set }));

vi.mock('../../db', () => ({
  getDb: () => ({ select, update }),
}));

const handleSessionCompleted = vi.fn();
vi.mock('../session-payment', () => ({
  handleSessionCompleted: (...args: unknown[]) => handleSessionCompleted(...args),
}));

import { computeJoinWindow, handleHmsWebhookEvent } from '../video.service';

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'session-1',
    status: 'SCHEDULED',
    riser_id: 'riser-1',
    lifter_id: 'lifter-1',
    riser_joined_at: null,
    lifter_joined_at: null,
    ...overrides,
  };
}

describe('video.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectRows = [];
    limit.mockImplementation(() => Promise.resolve(selectRows));
    updateWhere.mockReturnValue({ returning });
    returning.mockResolvedValue([]);
  });

  it('computes the 100ms join window around the scheduled session', () => {
    const { canJoinFrom, canJoinUntil } = computeJoinWindow(
      new Date('2026-07-06T09:00:00Z'),
      60,
    );

    expect(canJoinFrom.toISOString()).toBe('2026-07-06T08:55:00.000Z');
    expect(canJoinUntil.toISOString()).toBe('2026-07-06T10:10:00.000Z');
  });

  describe('peer_joined', () => {
    it('does not start the session when only one side has joined', async () => {
      selectRows = [sessionRow()];

      const result = await handleHmsWebhookEvent(
        { type: 'peer_joined', data: { room_id: 'room-123', customer_user_id: 'riser-1' } },
        new Date('2026-07-06T09:01:00Z'),
      );

      expect(result).toEqual({ handled: true, eventType: 'peer_joined', roomId: 'room-123' });
      // Only the riser_joined_at column update — no IN_PROGRESS flip yet.
      expect(update).toHaveBeenCalledTimes(1);
      expect(set).toHaveBeenCalledWith({ riser_joined_at: new Date('2026-07-06T09:01:00Z') });
    });

    it('starts the session once both sides have joined', async () => {
      // Riser already joined earlier; this event is the Lifter's join.
      selectRows = [sessionRow({ riser_joined_at: new Date('2026-07-06T09:00:00Z') })];

      const result = await handleHmsWebhookEvent(
        { type: 'peer_joined', data: { room_id: 'room-123', customer_user_id: 'lifter-1' } },
        new Date('2026-07-06T09:01:00Z'),
      );

      expect(result).toEqual({ handled: true, eventType: 'peer_joined', roomId: 'room-123' });
      expect(update).toHaveBeenCalledTimes(2);
      expect(set).toHaveBeenNthCalledWith(1, { lifter_joined_at: new Date('2026-07-06T09:01:00Z') });
      expect(set).toHaveBeenNthCalledWith(2, {
        status: 'IN_PROGRESS',
        started_at: new Date('2026-07-06T09:01:00Z'),
      });
    });

    it('is idempotent — a duplicate join for the same side is a no-op', async () => {
      selectRows = [sessionRow({ riser_joined_at: new Date('2026-07-06T09:00:00Z') })];

      await handleHmsWebhookEvent(
        { type: 'peer_joined', data: { room_id: 'room-123', customer_user_id: 'riser-1' } },
        new Date('2026-07-06T09:05:00Z'),
      );

      // riser_joined_at already set, lifter hasn't joined — nothing to update.
      expect(update).not.toHaveBeenCalled();
    });

    it('ignores a peer whose user id matches neither participant', async () => {
      selectRows = [sessionRow()];

      await handleHmsWebhookEvent(
        { type: 'peer_joined', data: { room_id: 'room-123', customer_user_id: 'stranger-1' } },
        new Date('2026-07-06T09:01:00Z'),
      );

      expect(update).not.toHaveBeenCalled();
    });

    it('does nothing once the session has already left SCHEDULED', async () => {
      selectRows = [sessionRow({ status: 'IN_PROGRESS' })];

      await handleHmsWebhookEvent(
        { type: 'peer_joined', data: { room_id: 'room-123', customer_user_id: 'riser-1' } },
        new Date('2026-07-06T09:01:00Z'),
      );

      expect(update).not.toHaveBeenCalled();
    });

    it('handles an unknown room id gracefully', async () => {
      selectRows = [];

      const result = await handleHmsWebhookEvent(
        { type: 'peer_joined', data: { room_id: 'room-404', customer_user_id: 'riser-1' } },
        new Date('2026-07-06T09:01:00Z'),
      );

      expect(result).toEqual({ handled: true, eventType: 'peer_joined', roomId: 'room-404' });
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe('session_ended', () => {
    it('marks session ended webhooks as handled', async () => {
      const result = await handleHmsWebhookEvent(
        { event: 'session_ended', payload: { room: { id: 'room-123' } } },
        new Date('2026-07-06T10:00:00Z'),
      );

      expect(result).toEqual({ handled: true, eventType: 'session_ended', roomId: 'room-123' });
      expect(update).toHaveBeenCalledTimes(1);
      expect(set).toHaveBeenCalledWith({ status: 'COMPLETED', ended_at: new Date('2026-07-06T10:00:00Z') });
    });

    it('starts escrow when the session_ended webhook completes a session', async () => {
      returning.mockResolvedValue([{ id: 'session-1' }]);

      await handleHmsWebhookEvent(
        { event: 'session_ended', payload: { room: { id: 'room-123' } } },
        new Date('2026-07-06T10:00:00Z'),
      );

      expect(handleSessionCompleted).toHaveBeenCalledWith('session-1');
    });

    it('does not start escrow when no session was completed (duplicate delivery)', async () => {
      returning.mockResolvedValue([]);

      await handleHmsWebhookEvent(
        { event: 'session_ended', payload: { room: { id: 'room-123' } } },
        new Date('2026-07-06T10:00:00Z'),
      );

      expect(handleSessionCompleted).not.toHaveBeenCalled();
    });
  });

  it('ignores unknown webhook payloads', async () => {
    const result = await handleHmsWebhookEvent({ type: 'room_created' });

    expect(result).toEqual({ handled: false, eventType: 'room_created', roomId: null });
    expect(update).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  });
});
