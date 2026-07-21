import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockVerify, mockInsertValues } = vi.hoisted(() => {
  const mockVerify = vi.fn();
  const mockInsertValues = vi.fn().mockResolvedValue(undefined);
  return { mockVerify, mockInsertValues };
});

vi.mock('svix', () => ({
  Webhook: class {
    verify = mockVerify;
  },
}));

// Thenable chain so `await db.select(...).from(...).where(...).limit(1)`
// resolves to an empty array — used by generateUniqueReferralCode's
// uniqueness check (webhooks/clerk.ts now generates a referral_code on every
// user.created/session.created insert).
function emptySelectChain() {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve([]),
  };
  return chain;
}

vi.mock('../../db', () => ({
  db: {
    insert: vi.fn().mockReturnValue({ values: mockInsertValues }),
    select: vi.fn(() => emptySelectChain()),
  },
}));

import { clerkWebhookRouter } from '../../routes/webhooks/clerk';

function buildApp() {
  const app = express();
  app.use('/api/webhooks/clerk', express.raw({ type: 'application/json' }), clerkWebhookRouter);
  return app;
}

const SVIX_HEADERS = {
  'svix-id': 'msg_test',
  'svix-timestamp': '1700000000',
  'svix-signature': 'v1,invalid',
  'content-type': 'application/json',
};

describe('POST /api/webhooks/clerk', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInsertValues.mockResolvedValue(undefined);
  });

  it('returns 400 with invalid_signature when Svix verify throws', async () => {
    mockVerify.mockImplementation(() => { throw new Error('Webhook signature verification failed'); });

    const app = buildApp();
    const res = await request(app)
      .post('/api/webhooks/clerk')
      .set(SVIX_HEADERS)
      .send(Buffer.from(JSON.stringify({ type: 'session.created', data: {} })));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid_signature' });
  });

  it('session.created event writes SIGN_IN audit log and returns received:true', async () => {
    mockVerify.mockReturnValue({
      type: 'session.created',
      data: { user_id: 'user_test_123', id: 'sess_abc' },
    });

    const app = buildApp();
    const res = await request(app)
      .post('/api/webhooks/clerk')
      .set(SVIX_HEADERS)
      .send(Buffer.from('{}'));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true });
    expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({ action: 'SIGN_IN' }));
    const callArg = mockInsertValues.mock.calls[0][0];
    expect(callArg).not.toHaveProperty('email');
    expect(callArg).not.toHaveProperty('name');
    expect(callArg).not.toHaveProperty('bio');
  });

  it('session.ended event writes SIGN_OUT audit log', async () => {
    mockVerify.mockReturnValue({
      type: 'session.ended',
      data: { user_id: 'user_test_123', id: 'sess_abc' },
    });

    const app = buildApp();
    await request(app).post('/api/webhooks/clerk').set(SVIX_HEADERS).send(Buffer.from('{}'));
    expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({ action: 'SIGN_OUT' }));
  });

  it('user.created event writes SIGN_UP audit log', async () => {
    mockVerify.mockReturnValue({ type: 'user.created', data: { id: 'user_test_123' } });

    const app = buildApp();
    await request(app).post('/api/webhooks/clerk').set(SVIX_HEADERS).send(Buffer.from('{}'));
    expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({ action: 'SIGN_UP' }));
  });

  it('session.token_refreshed event writes TOKEN_REFRESH audit log', async () => {
    mockVerify.mockReturnValue({
      type: 'session.token_refreshed',
      data: { user_id: 'user_test_123', id: 'sess_abc' },
    });

    const app = buildApp();
    await request(app).post('/api/webhooks/clerk').set(SVIX_HEADERS).send(Buffer.from('{}'));
    expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({ action: 'TOKEN_REFRESH' }));
  });

  it('unknown event type returns received:true without writing to audit_logs', async () => {
    mockVerify.mockReturnValue({ type: 'user.updated', data: {} });

    const app = buildApp();
    const res = await request(app).post('/api/webhooks/clerk').set(SVIX_HEADERS).send(Buffer.from('{}'));
    expect(res.status).toBe(200);
    expect(mockInsertValues).not.toHaveBeenCalled();
  });
});
