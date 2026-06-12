import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.hoisted(() => {
  process.env['DATABASE_URL'] ??=
    'postgresql://postgres:postgres@127.0.0.1:5432/lyftrr';
  process.env['REDIS_URL'] ??= 'redis://127.0.0.1:6379';
  process.env['CLERK_SECRET_KEY'] ??=
    'sk_test_01234567890123456789012345678901';
  process.env['CLERK_PUBLISHABLE_KEY'] ??=
    'pk_test_01234567890123456789012345678901';
  process.env['NODE_ENV'] ??= 'test';
});

const USER_UUID = '550e8400-e29b-41d4-a716-446655440000';
const CLERK_ID = 'user_clerk_reset_test';

const {
  mockResetUserData,
  mockResolveUserByIdentifier,
  mockAuthenticateTrajectoryRequest,
  mockRequireSelfUserReset,
  mockRequireAdminUserReset,
  mockGetDb,
} = vi.hoisted(() => ({
  mockResetUserData: vi.fn(),
  mockResolveUserByIdentifier: vi.fn(),
  mockAuthenticateTrajectoryRequest: vi.fn(),
  mockRequireSelfUserReset: vi.fn(),
  mockRequireAdminUserReset: vi.fn(),
  mockGetDb: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));

vi.mock('../../services/user-reset.service', () => ({
  resetUserData: mockResetUserData,
  resolveUserByIdentifier: mockResolveUserByIdentifier,
  UserNotFoundForResetError: class UserNotFoundForResetError extends Error {
    constructor() {
      super('user_not_found');
      this.name = 'UserNotFoundForResetError';
    }
  },
}));

vi.mock('../../middleware/trajectory-auth', () => ({
  authenticateTrajectoryRequest: mockAuthenticateTrajectoryRequest,
}));

vi.mock('../../lib/require-user-reset', () => ({
  requireSelfUserReset: mockRequireSelfUserReset,
  requireAdminUserReset: mockRequireAdminUserReset,
}));

import express from 'express';
import request from 'supertest';
import { usersRouter } from '../../routes/users';
import { UserNotFoundForResetError } from '../../services/user-reset.service';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/users', usersRouter);
  return app;
}

describe('DELETE /api/users/me/reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDb.mockReturnValue({});
    mockAuthenticateTrajectoryRequest.mockResolvedValue({
      userId: USER_UUID,
      clerkId: CLERK_ID,
      plan: 'rise',
      userType: 'riser',
    });
    mockRequireSelfUserReset.mockResolvedValue({
      userId: USER_UUID,
      clerkId: CLERK_ID,
      plan: 'rise',
      userType: 'riser',
      isAdmin: false,
    });
    mockResetUserData.mockResolvedValue({
      success: true,
      userId: USER_UUID,
      clerkId: CLERK_ID,
      plan: 'discover',
      userType: 'riser',
    });
  });

  it('returns 401 when unauthenticated', async () => {
    mockAuthenticateTrajectoryRequest.mockResolvedValue(null);
    const res = await request(buildApp()).delete('/api/users/me/reset');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('returns 403 when authorization fails', async () => {
    mockRequireSelfUserReset.mockImplementation(async (_req, res) => {
      res.status(403).json({ error: 'forbidden' });
      return null;
    });
    const res = await request(buildApp())
      .delete('/api/users/me/reset')
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(403);
    expect(mockResetUserData).not.toHaveBeenCalled();
  });

  it('returns 200 and reset payload on success', async () => {
    const res = await request(buildApp())
      .delete('/api/users/me/reset')
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      userId: USER_UUID,
      clerkId: CLERK_ID,
      plan: 'discover',
      userType: 'riser',
    });
    expect(mockResetUserData).toHaveBeenCalledWith(
      expect.anything(),
      USER_UUID,
      { actorUserId: USER_UUID },
    );
  });

  it('returns 404 when user row disappears before reset', async () => {
    mockResetUserData.mockRejectedValue(new UserNotFoundForResetError());
    const res = await request(buildApp())
      .delete('/api/users/me/reset')
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'user_not_found' });
  });
});

describe('DELETE /api/users/:userId/reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDb.mockReturnValue({});
    mockResolveUserByIdentifier.mockResolvedValue({
      id: USER_UUID,
      clerk_id: CLERK_ID,
    });
    mockRequireAdminUserReset.mockResolvedValue({
      userId: USER_UUID,
      clerkId: CLERK_ID,
      plan: 'rise',
      userType: 'riser',
      isAdmin: true,
    });
    mockResetUserData.mockResolvedValue({
      success: true,
      userId: USER_UUID,
      clerkId: CLERK_ID,
      plan: 'discover',
      userType: 'riser',
    });
  });

  it('returns 403 when caller is not admin', async () => {
    mockRequireAdminUserReset.mockImplementation(async (_req, res) => {
      res.status(403).json({ error: 'forbidden' });
      return null;
    });
    const res = await request(buildApp())
      .delete(`/api/users/${CLERK_ID}/reset`)
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(403);
    expect(mockResetUserData).not.toHaveBeenCalled();
  });

  it('returns 404 for unknown identifier', async () => {
    mockResolveUserByIdentifier.mockResolvedValue(null);
    const res = await request(buildApp())
      .delete(`/api/users/${CLERK_ID}/reset`)
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'user_not_found' });
  });

  it('resolves Clerk id and returns 200', async () => {
    const res = await request(buildApp())
      .delete(`/api/users/${CLERK_ID}/reset`)
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(200);
    expect(mockResolveUserByIdentifier).toHaveBeenCalledWith(
      expect.anything(),
      CLERK_ID,
    );
    expect(mockResetUserData).toHaveBeenCalledWith(
      expect.anything(),
      USER_UUID,
      { actorUserId: USER_UUID },
    );
  });

  it('resolves internal UUID and returns 200', async () => {
    const res = await request(buildApp())
      .delete(`/api/users/${USER_UUID}/reset`)
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(200);
    expect(mockResolveUserByIdentifier).toHaveBeenCalledWith(
      expect.anything(),
      USER_UUID,
    );
  });
});
