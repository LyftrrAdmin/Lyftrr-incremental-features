import { describe, expect, it, vi, beforeEach } from 'vitest';

const RISER_ID = '550e8400-e29b-41d4-a716-446655440001';
const LIFTER_ID = '550e8400-e29b-41d4-a716-446655440002';
const STRANGER_ID = '550e8400-e29b-41d4-a716-446655440003';
const SESSION_ID = '660e8400-e29b-41d4-a716-446655440001';

function sessionRow(overrides: Record<string, unknown> = {}) {
  return { id: SESSION_ID, riser_id: RISER_ID, lifter_id: LIFTER_ID, ...overrides };
}

// Thenable chain so `await db.select(...).from(...).where(...)` resolves to
// `rows` regardless of further chain methods (innerJoin/orderBy/limit).
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

/** Each successive `select()` call consumes the next entry of `selects`, in call order. */
function makeDb(selects: unknown[][]) {
  let i = 0;
  const select = vi.fn(() => selectChain(selects[i++] ?? []));
  const insert = vi.fn(() => ({
    values: vi.fn((v: Record<string, unknown>) => ({
      returning: vi.fn().mockResolvedValue([
        { id: '770e8400-e29b-41d4-a716-446655440001', sent_at: new Date('2026-07-06T09:00:00Z'), ...v },
      ]),
    })),
  }));
  return { select, insert };
}

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));
vi.mock('../../db', () => ({ getDb: mockGetDb }));

import { postSessionMessage, getSessionMessages } from '../session-messages.service';
import { SessionNotFoundError, SessionForbiddenError } from '../sessions.service';
import type { TrajectoryAuthContext } from '../../middleware/trajectory-auth';

function ctx(userId: string): TrajectoryAuthContext {
  return { userId, clerkId: `clerk-${userId}`, plan: 'accelerate', userType: 'riser' };
}

describe('session-messages.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('postSessionMessage', () => {
    it('persists a message from a real participant', async () => {
      mockGetDb.mockReturnValue(makeDb([[sessionRow()], [{ name: 'Riya' }]]));

      const view = await postSessionMessage(ctx(RISER_ID), SESSION_ID, 'hello');

      expect(view.content).toBe('hello');
      expect(view.sender_name).toBe('Riya');
      expect(view.session_id).toBe(SESSION_ID);
    });

    it('rejects a non-participant', async () => {
      mockGetDb.mockReturnValue(makeDb([[sessionRow()]]));

      await expect(postSessionMessage(ctx(STRANGER_ID), SESSION_ID, 'hi')).rejects.toBeInstanceOf(
        SessionForbiddenError,
      );
    });

    it('404s for an unknown session', async () => {
      mockGetDb.mockReturnValue(makeDb([[]]));

      await expect(postSessionMessage(ctx(RISER_ID), SESSION_ID, 'hi')).rejects.toBeInstanceOf(
        SessionNotFoundError,
      );
    });
  });

  describe('getSessionMessages', () => {
    it('returns messages for a participant, oldest first', async () => {
      const rows = [
        {
          message: {
            id: '770e8400-e29b-41d4-a716-446655440002',
            session_id: SESSION_ID,
            sender_id: RISER_ID,
            content: 'hi',
            sent_at: new Date('2026-07-06T09:00:00Z'),
          },
          senderName: 'Riya',
        },
        {
          message: {
            id: '770e8400-e29b-41d4-a716-446655440003',
            session_id: SESSION_ID,
            sender_id: LIFTER_ID,
            content: 'hey',
            sent_at: new Date('2026-07-06T09:01:00Z'),
          },
          senderName: 'Arun',
        },
      ];
      mockGetDb.mockReturnValue(makeDb([[sessionRow()], rows]));

      const messages = await getSessionMessages(ctx(LIFTER_ID), SESSION_ID);

      expect(messages).toHaveLength(2);
      expect(messages[0]!.content).toBe('hi');
      expect(messages[0]!.sender_name).toBe('Riya');
      expect(messages[1]!.content).toBe('hey');
    });

    it('rejects a non-participant', async () => {
      mockGetDb.mockReturnValue(makeDb([[sessionRow()]]));

      await expect(getSessionMessages(ctx(STRANGER_ID), SESSION_ID)).rejects.toBeInstanceOf(
        SessionForbiddenError,
      );
    });
  });
});
