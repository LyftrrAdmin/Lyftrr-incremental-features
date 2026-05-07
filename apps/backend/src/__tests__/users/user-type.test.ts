import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import supertest from 'supertest';

const mockDb = {
  select: vi.fn(),
  update: vi.fn(),
};

const { mockVerifyToken } = vi.hoisted(() => ({
  mockVerifyToken: vi.fn(),
}));

vi.mock('@clerk/backend', () => ({
  verifyToken: mockVerifyToken,
}));

vi.mock('../../db', () => ({
  getDb: () => mockDb,
  schema: {
    users: { id: 'id', clerk_id: 'clerk_id', user_type: 'user_type', updated_at: 'updated_at' },
  },
}));

import { usersRouter } from '../../routes/users';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/users', usersRouter);
  return app;
}

function updateReturning(rows: unknown[]) {
  return {
    set: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue(rows),
      }),
    }),
  };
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

describe('POST /api/users/:id/role', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updates role to riser and returns 200', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u1' });
    mockDb.select.mockReturnValueOnce(selectOnce([{ id: 'u1', clerk_id: 'clerk_u1' }]));
    mockDb.update.mockReturnValueOnce(updateReturning([{ id: 'u1', user_type: 'riser' }]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/u1/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'RISER' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, userId: 'u1', userType: 'riser' });
  });

  it('updates role to lifter and returns 200', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u2' });
    mockDb.select.mockReturnValueOnce(selectOnce([{ id: 'u2', clerk_id: 'clerk_u2' }]));
    mockDb.update.mockReturnValueOnce(updateReturning([{ id: 'u2', user_type: 'lifter' }]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/u2/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'LIFTER' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, userId: 'u2', userType: 'lifter' });
  });

  it('updates role to both and returns 200', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u3' });
    mockDb.select.mockReturnValueOnce(selectOnce([{ id: 'u3', clerk_id: 'clerk_u3' }]));
    mockDb.update.mockReturnValueOnce(updateReturning([{ id: 'u3', user_type: 'both' }]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/u3/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'BOTH' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, userId: 'u3', userType: 'both' });
  });

  it('returns 400 for invalid role', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u1' });
    mockDb.select.mockReturnValueOnce(selectOnce([{ id: 'u1', clerk_id: 'clerk_u1' }]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/u1/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'INVALID_ROLE' });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, error: 'invalid_role' });
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('returns 404 when user does not exist', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_missing' });
    mockDb.select.mockReturnValueOnce(selectOnce([]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/unknown/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'LIFTER' });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: 'user_not_found' });
  });

  it('returns 401 when authorization header is missing', async () => {
    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/u1/role')
      .send({ role: 'RISER' });

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, error: 'unauthorized' });
  });

  it('returns 401 for invalid token', async () => {
    mockVerifyToken.mockRejectedValue(new Error('bad token'));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/u1/role')
      .set('authorization', 'Bearer invalid-token')
      .send({ role: 'RISER' });

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, error: 'unauthorized' });
  });

  it('returns 403 when token user does not match target user', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_attacker' });
    mockDb.select.mockReturnValueOnce(selectOnce([{ id: 'u1', clerk_id: 'clerk_victim' }]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/u1/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'RISER' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ success: false, error: 'forbidden' });
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});
