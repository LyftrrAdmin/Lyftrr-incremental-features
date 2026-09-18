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

function selectReturning(rows: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue(rows),
      }),
    }),
  };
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

describe('POST /api/users/:id/role', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // user_type is deliberately NOT merged to 'both' here anymore — only once the
  // added role's onboarding actually completes (onboarding.service.ts). This
  // endpoint just records the attempt (onboarding_phase, best-effort via Clerk)
  // so proxy.ts lets the caller into that role's /onboarding/** subtree.
  it('starting to add Lifter leaves user_type unchanged — never calls update', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u1' });
    mockDb.select.mockReturnValueOnce(selectReturning([{ id: 'uuid-1', user_type: 'riser' }]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_u1/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'LIFTER' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, userId: 'uuid-1', userType: 'riser' });
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('starting to add Riser leaves user_type unchanged — never calls update', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u2' });
    mockDb.select.mockReturnValueOnce(selectReturning([{ id: 'uuid-2', user_type: 'lifter' }]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_u2/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'RISER' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, userId: 'uuid-2', userType: 'lifter' });
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('rejects BOTH — this endpoint starts a single role, not the merged end state', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u3' });

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_u3/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'BOTH' });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, error: 'invalid_role' });
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it('is a no-op when the caller already has the requested role — does not call update', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u4' });
    mockDb.select.mockReturnValueOnce(selectReturning([{ id: 'uuid-4', user_type: 'riser' }]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_u4/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'RISER' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, userId: 'uuid-4', userType: 'riser' });
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('never downgrades — a "both" user requesting a single role stays both and does not call update', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u5' });
    mockDb.select.mockReturnValueOnce(selectReturning([{ id: 'uuid-5', user_type: 'both' }]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_u5/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'LIFTER' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, userId: 'uuid-5', userType: 'both' });
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('returns 400 for invalid role', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_u1' });

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_u1/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'INVALID_ROLE' });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, error: 'invalid_role' });
    expect(mockDb.select).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('returns 404 when user does not exist in DB', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_missing' });
    mockDb.select.mockReturnValueOnce(selectReturning([]));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_missing/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'LIFTER' });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: 'user_not_found' });
  });

  it('returns 401 when authorization header is missing', async () => {
    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_u1/role')
      .send({ role: 'RISER' });

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, error: 'unauthorized' });
  });

  it('returns 401 for invalid token', async () => {
    mockVerifyToken.mockRejectedValue(new Error('bad token'));

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_u1/role')
      .set('authorization', 'Bearer invalid-token')
      .send({ role: 'RISER' });

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, error: 'unauthorized' });
  });

  it('returns 403 when token user does not match URL param', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_attacker' });

    const app = buildApp();
    const res = await supertest(app)
      .post('/api/users/clerk_victim/role')
      .set('authorization', 'Bearer test-token')
      .send({ role: 'RISER' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ success: false, error: 'forbidden' });
    expect(mockDb.select).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});
