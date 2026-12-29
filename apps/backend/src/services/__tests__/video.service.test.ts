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

// ── insert() chain — used by the late-join reliability-event path ────────────
const insertValues = vi.fn();
const insert = vi.fn(() => ({ values: insertValues }));

vi.mock('../../db', () => ({
  getDb: () => ({ select, update, insert }),
}));

const handleSessionCompleted = vi.fn();
const refundSessionPayment = vi.fn().mockResolvedValue(undefined);
vi.mock('../session-payment', () => ({
  handleSessionCompleted: (...args: unknown[]) => handleSessionCompleted(...args),
  refundSessionPayment: (...args: unknown[]) => refundSessionPayment(...args),
}));

const refreshReputationScore = vi.fn().mockResolvedValue(undefined);
vi.mock('../reputation.service', () => ({
  refreshReputationScore: (...args: unknown[]) => refreshReputationScore(...args),
}));

const notifyFeedbackRequested = vi.fn().mockResolvedValue(undefined);
vi.mock('../session-lifecycle-notifications', () => ({
  notifyBookingConfirmed: vi.fn().mockResolvedValue(undefined),
  notifyCancelled: vi.fn().mockResolvedValue(undefined),
  notifyFeedbackRequested: (...args: unknown[]) => notifyFeedbackRequested(...args),
}));

import { computeJoinWindow, handleHmsWebhookEvent, cancelSessionAndDisableRoom } from '../video.service';

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'session-1',
    status: 'SCHEDULED',
    riser_id: 'riser-1',
    lifter_id: 'lifter-1',
    riser_joined_at: null,
    lifter_joined_at: null,
    // On time by default (equals the timestamp most tests join at) — tests
    // that want a late join override this explicitly.
    scheduled_at: new Date('2026-07-06T09:01:00Z'),
    ...overrides,
  };
}

const CANCEL_SESSION_ID = '660e8400-e29b-41d4-a716-446655440099';
const CANCEL_RISER_ID = '550e8400-e29b-41d4-a716-446655440091';
const CANCEL_LIFTER_ID = '550e8400-e29b-41d4-a716-446655440092';

// Full row shape toSessionView's zod parse requires — video_room_id: null so
// cancelSessionAndDisableRoom skips the real 100ms disableHmsRoom HTTP call,
// isolating the reliability-event logic under test.
function cancellableSessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: CANCEL_SESSION_ID,
    status: 'SCHEDULED',
    riser_id: CANCEL_RISER_ID,
    lifter_id: CANCEL_LIFTER_ID,
    offering_id: null,
    topic: 'Mock Interview',
    topic_notes: null,
    scheduled_at: new Date('2026-07-06T09:00:00Z'),
    video_room_id: null,
    started_at: null,
    ended_at: null,
    created_at: new Date('2026-07-06T08:00:00Z'),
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

    it('records a late_join reliability event when joining well past the scheduled start', async () => {
      // scheduled_at defaults to 09:01; LATE_JOIN_GRACE_MS is 5 minutes.
      selectRows = [sessionRow({ scheduled_at: new Date('2026-07-06T09:00:00Z') })];

      await handleHmsWebhookEvent(
        { type: 'peer_joined', data: { room_id: 'room-123', customer_user_id: 'riser-1' } },
        new Date('2026-07-06T09:07:00Z'), // 7 minutes late
      );

      expect(insertValues).toHaveBeenCalledWith(
        expect.objectContaining({ session_id: 'session-1', user_id: 'riser-1', role: 'riser', event_type: 'late_join' }),
      );
      expect(refreshReputationScore).toHaveBeenCalledWith('riser-1', 'riser');
    });

    it('does not record a late_join event for an on-time join', async () => {
      selectRows = [sessionRow({ scheduled_at: new Date('2026-07-06T09:00:00Z') })];

      await handleHmsWebhookEvent(
        { type: 'peer_joined', data: { room_id: 'room-123', customer_user_id: 'riser-1' } },
        new Date('2026-07-06T09:02:00Z'), // 2 minutes — within the 5-minute grace period
      );

      expect(insertValues).not.toHaveBeenCalled();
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
    // A live session whose scheduled end (09:00 + 30 min) is before the 10:00 webhook.
    const overdueSession = () =>
      sessionRow({
        status: 'IN_PROGRESS',
        scheduled_at: new Date('2026-07-06T09:00:00Z'),
        duration_minutes: 30,
      });

    it('leaves the session open when the room empties before the scheduled end', async () => {
      selectRows = [overdueSession()];

      await handleHmsWebhookEvent(
        { event: 'session_ended', payload: { room: { id: 'room-123' } } },
        new Date('2026-07-06T09:20:00Z'),
      );

      expect(update).not.toHaveBeenCalled();
      expect(handleSessionCompleted).not.toHaveBeenCalled();
    });

    it('marks session ended webhooks as handled', async () => {
      selectRows = [overdueSession()];
      const result = await handleHmsWebhookEvent(
        { event: 'session_ended', payload: { room: { id: 'room-123' } } },
        new Date('2026-07-06T10:00:00Z'),
      );

      expect(result).toEqual({ handled: true, eventType: 'session_ended', roomId: 'room-123' });
      expect(update).toHaveBeenCalledTimes(1);
      expect(set).toHaveBeenCalledWith({ status: 'COMPLETED', ended_at: new Date('2026-07-06T10:00:00Z') });
    });

    it('starts escrow when the session_ended webhook completes a session', async () => {
      selectRows = [overdueSession()];
      returning.mockResolvedValue([{ id: 'session-1' }]);

      await handleHmsWebhookEvent(
        { event: 'session_ended', payload: { room: { id: 'room-123' } } },
        new Date('2026-07-06T10:00:00Z'),
      );

      expect(handleSessionCompleted).toHaveBeenCalledWith('session-1');
    });

    it('does not start escrow when no session was completed (duplicate delivery)', async () => {
      selectRows = [overdueSession()];
      returning.mockResolvedValue([]);

      await handleHmsWebhookEvent(
        { event: 'session_ended', payload: { room: { id: 'room-123' } } },
        new Date('2026-07-06T10:00:00Z'),
      );

      expect(handleSessionCompleted).not.toHaveBeenCalled();
    });
  });

  it('marks a recording lifecycle event as handled without touching the DB', async () => {
    const result = await handleHmsWebhookEvent({
      type: 'beam.recording.success',
      data: { room_id: 'room-123' },
    });

    expect(result).toEqual({ handled: true, eventType: 'beam_recording_success', roomId: 'room-123' });
  });

  it('ignores unknown webhook payloads', async () => {
    const result = await handleHmsWebhookEvent({ type: 'room_created' });

    expect(result).toEqual({ handled: false, eventType: 'room_created', roomId: null });
    expect(update).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  });

  describe('cancelSessionAndDisableRoom', () => {
    function ctx(userId: string) {
      return { userId, clerkId: `clerk-${userId}`, plan: 'accelerate', userType: 'riser' as const };
    }

    it('records a cancellation reliability event when cancelling a SCHEDULED session', async () => {
      selectRows = [cancellableSessionRow()];
      returning.mockResolvedValue([cancellableSessionRow({ status: 'CANCELLED' })]);

      await cancelSessionAndDisableRoom(ctx(CANCEL_RISER_ID), CANCEL_SESSION_ID, new Date('2026-07-06T09:05:00Z'));

      expect(insertValues).toHaveBeenCalledWith(
        expect.objectContaining({
          session_id: CANCEL_SESSION_ID,
          user_id: CANCEL_RISER_ID,
          role: 'riser',
          event_type: 'cancellation',
        }),
      );
      expect(refreshReputationScore).toHaveBeenCalledWith(CANCEL_RISER_ID, 'riser');
    });

    it('attributes the event to whichever side actually cancelled', async () => {
      selectRows = [cancellableSessionRow()];
      returning.mockResolvedValue([cancellableSessionRow({ status: 'CANCELLED' })]);

      await cancelSessionAndDisableRoom(ctx(CANCEL_LIFTER_ID), CANCEL_SESSION_ID, new Date('2026-07-06T09:05:00Z'));

      expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({ role: 'lifter' }));
      expect(refreshReputationScore).toHaveBeenCalledWith(CANCEL_LIFTER_ID, 'lifter');
    });

    it('does not record a reliability event for a not-yet-scheduled cancellation', async () => {
      selectRows = [cancellableSessionRow({ status: 'PENDING' })];
      returning.mockResolvedValue([cancellableSessionRow({ status: 'CANCELLED' })]);

      await cancelSessionAndDisableRoom(ctx(CANCEL_RISER_ID), CANCEL_SESSION_ID, new Date('2026-07-06T09:05:00Z'));

      // The audit log insert still fires — only the reliability event is skipped.
      expect(insertValues).not.toHaveBeenCalledWith(expect.objectContaining({ event_type: 'cancellation' }));
      expect(refreshReputationScore).not.toHaveBeenCalled();
    });

    it('refunds when cancelling at least 24h before the scheduled start time', async () => {
      // scheduled_at is 2026-07-06T09:00:00Z; cancelling 25h before that.
      selectRows = [cancellableSessionRow()];
      returning.mockResolvedValue([cancellableSessionRow({ status: 'CANCELLED' })]);

      await cancelSessionAndDisableRoom(ctx(CANCEL_RISER_ID), CANCEL_SESSION_ID, new Date('2026-07-05T08:00:00Z'));

      expect(refundSessionPayment).toHaveBeenCalledWith(CANCEL_SESSION_ID, CANCEL_RISER_ID, 'session_cancelled');
    });

    it('does not refund when cancelling within 24h of the scheduled start time', async () => {
      selectRows = [cancellableSessionRow()];
      returning.mockResolvedValue([cancellableSessionRow({ status: 'CANCELLED' })]);

      await cancelSessionAndDisableRoom(ctx(CANCEL_RISER_ID), CANCEL_SESSION_ID, new Date('2026-07-06T09:05:00Z'));

      expect(refundSessionPayment).not.toHaveBeenCalled();
    });

    it('applies the same 24h refund window even for a not-yet-accepted PENDING request', async () => {
      selectRows = [cancellableSessionRow({ status: 'PENDING' })];
      returning.mockResolvedValue([cancellableSessionRow({ status: 'CANCELLED' })]);

      await cancelSessionAndDisableRoom(ctx(CANCEL_RISER_ID), CANCEL_SESSION_ID, new Date('2026-07-06T09:05:00Z'));

      expect(refundSessionPayment).not.toHaveBeenCalled();
    });
  });
});
