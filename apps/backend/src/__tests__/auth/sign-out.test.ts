import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import supertest from 'supertest';

// T051: Tests for POST /api/auth/sign-out

vi.mock('../../db', () => ({
  getDb: () => ({
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([{ id: 'user-1', user_type: 'riser' }]),
        }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockResolvedValue([]),
    }),
  }),
  schema: {
    users:     { clerk_id: 'clerk_id', id: 'id', user_type: 'user_type' },
    auditLogs: { actor_user_id: 'actor_user_id', action: 'action' },
  },
}));

import { signOutRouter } from '../../routes/auth/sign-out';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth/sign-out', signOutRouter);
  return app;
}

describe('POST /api/auth/sign-out', () => {
  it('redirects to / on sign-out', async () => {
    const app = buildApp();
    const res = await supertest(app)
      .post('/api/auth/sign-out')
      .set('x-clerk-user-id', 'clerk_123');

    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe('/');
  });

  it('redirects to / even when unauthenticated (no clerk user id)', async () => {
    const app = buildApp();
    const res = await supertest(app).post('/api/auth/sign-out');
    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe('/');
  });
});
