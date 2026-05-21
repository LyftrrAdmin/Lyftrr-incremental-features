import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import supertest from 'supertest';

// T033: Tests for GET /api/auth/status

// Singleton mock DB so the test and the route share the same instance
const mockDb = {
  select: vi.fn(),
};

const { mockVerifyToken } = vi.hoisted(() => ({ mockVerifyToken: vi.fn() }));
vi.mock('@clerk/backend', () => ({ verifyToken: mockVerifyToken }));

vi.mock('../../db', () => ({
  getDb: () => mockDb,
  schema: {
    users:          { clerk_id: 'clerk_id', user_type: 'user_type', id: 'id' },
    consentRecords: { user_id: 'user_id' },
  },
}));

import { statusRouter } from '../../routes/auth/status';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth/status', statusRouter);
  return app;
}

function selectOnce(rows: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue(rows),
      }),
    }),
  };
}

describe('GET /api/auth/status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('unauthenticated request returns { authenticated: false }', async () => {
    const app = buildApp();
    const res = await supertest(app).get('/api/auth/status');
    expect(res.status).toBe(200);
    expect(res.body.authenticated).toBe(false);
  });

  it('authenticated riser with completed onboarding returns correct shape', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_1' });
    mockDb.select
      .mockReturnValueOnce(selectOnce([{ id: 'u1', user_type: 'riser', clerk_id: 'clerk_1' }]))
      .mockReturnValueOnce(selectOnce([{ id: 'consent-1' }]));

    const app = buildApp();
    const res = await supertest(app)
      .get('/api/auth/status')
      .set('Authorization', 'Bearer tok_1');

    expect(res.status).toBe(200);
    expect(res.body.authenticated).toBe(true);
    expect(res.body.userType).toBe('riser');
    expect(res.body.onboardingComplete).toBe(true);
  });

  it('authenticated lifter returns userType: lifter', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_2' });
    mockDb.select
      .mockReturnValueOnce(selectOnce([{ id: 'u2', user_type: 'lifter', clerk_id: 'clerk_2' }]))
      .mockReturnValueOnce(selectOnce([]));

    const app = buildApp();
    const res = await supertest(app)
      .get('/api/auth/status')
      .set('Authorization', 'Bearer tok_2');

    expect(res.body.userType).toBe('lifter');
  });

  it('authenticated user with both roles returns userType: both', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_3' });
    mockDb.select
      .mockReturnValueOnce(selectOnce([{ id: 'u3', user_type: 'both', clerk_id: 'clerk_3' }]))
      .mockReturnValueOnce(selectOnce([]));

    const app = buildApp();
    const res = await supertest(app)
      .get('/api/auth/status')
      .set('Authorization', 'Bearer tok_3');

    expect(res.body.userType).toBe('both');
  });
});
