import { describe, expect, it, vi, beforeEach } from 'vitest';

const returning = vi.fn();
const where = vi.fn(() => ({ returning }));
const set = vi.fn(() => ({ where }));
const update = vi.fn(() => ({ set }));

vi.mock('../../db', () => ({
  getDb: () => ({ update }),
}));

const handleSessionCompleted = vi.fn();
vi.mock('../session-payment', () => ({
  handleSessionCompleted: (...args: unknown[]) => handleSessionCompleted(...args),
}));

import { computeJoinWindow, handleHmsWebhookEvent } from '../video.service';

describe('video.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    where.mockReturnValue({ returning });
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

  it('marks peer joined webhooks as handled', async () => {
    const result = await handleHmsWebhookEvent(
      { type: 'peer_joined', data: { room_id: 'room-123' } },
      new Date('2026-07-06T09:01:00Z'),
    );

    expect(result).toEqual({ handled: true, eventType: 'peer_joined', roomId: 'room-123' });
    expect(update).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith({ status: 'IN_PROGRESS', started_at: new Date('2026-07-06T09:01:00Z') });
  });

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

  it('does not start escrow when no session was completed', async () => {
    returning.mockResolvedValue([]);

    await handleHmsWebhookEvent(
      { event: 'session_ended', payload: { room: { id: 'room-123' } } },
      new Date('2026-07-06T10:00:00Z'),
    );

    expect(handleSessionCompleted).not.toHaveBeenCalled();
  });

  it('ignores unknown webhook payloads', async () => {
    const result = await handleHmsWebhookEvent({ type: 'room_created' });

    expect(result).toEqual({ handled: false, eventType: 'room_created', roomId: null });
    expect(update).not.toHaveBeenCalled();
  });
});
