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

const { mockGetUserSettings, mockPatchUserSettings, mockGetDb } = vi.hoisted(() => ({
  mockGetUserSettings: vi.fn(),
  mockPatchUserSettings: vi.fn(),
  mockGetDb: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));

vi.mock('../../services/user-settings.service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../services/user-settings.service')>();
  return {
    ...actual,
    getUserSettings: mockGetUserSettings,
    patchUserSettings: mockPatchUserSettings,
  };
});

import express from 'express';
import request from 'supertest';
import { usersRouter } from '../../routes/users';
import { DEFAULT_NOTIFICATION_PREFS, DEFAULT_PRIVACY_SETTINGS } from '../../services/user-settings.service';

const USER_UUID = '550e8400-e29b-41d4-a716-446655440000';

const sampleSettings = {
  notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
  privacySettings: DEFAULT_PRIVACY_SETTINGS,
};

function makeAuthDb(userId = USER_UUID) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: userId,
              clerk_id: 'clerk_1',
              plan: 'rise',
              user_type: 'riser',
            },
          ]),
        }),
      }),
    }),
  };
}

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/users', usersRouter);
  return app;
}

describe('GET /api/users/:id/settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 without auth headers', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app).get(`/api/users/${USER_UUID}/settings`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('returns 403 when requesting another user settings', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const otherId = '660e8400-e29b-41d4-a716-446655440001';
    const res = await request(app)
      .get(`/api/users/${otherId}/settings`)
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'forbidden' });
    expect(mockGetUserSettings).not.toHaveBeenCalled();
  });

  it('returns defaults when the user exists', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetUserSettings.mockResolvedValueOnce(sampleSettings);
    const app = buildApp();
    const res = await request(app)
      .get(`/api/users/${USER_UUID}/settings`)
      .set('x-lyftrr-test-user-id', USER_UUID);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(sampleSettings);
    expect(res.body.notificationPrefs.communityActivity).toEqual({
      push: false,
      inApp: true,
    });
    expect(mockGetUserSettings).toHaveBeenCalledWith(USER_UUID);
  });

  it('returns 404 when the user does not exist', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetUserSettings.mockResolvedValueOnce(null);
    const app = buildApp();
    const res = await request(app)
      .get(`/api/users/${USER_UUID}/settings`)
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'user_not_found' });
  });
});

describe('PATCH /api/users/:id/settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 for an empty patch body', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/settings`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_body');
  });

  it('returns 400 for invalid enum values', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/settings`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({ privacySettings: { profileVisibility: 'connections_only' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_body');
  });

  it('returns 400 for invalid boolean types', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/settings`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({
        notificationPrefs: {
          sessionReminders: { push: 'yes' },
        },
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_body');
  });

  it('persists partial nested updates and returns the updated settings', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const updated = {
      ...sampleSettings,
      notificationPrefs: {
        ...DEFAULT_NOTIFICATION_PREFS,
        sessionReminders: { push: false, inApp: true },
      },
      privacySettings: {
        ...DEFAULT_PRIVACY_SETTINGS,
        profileVisibility: 'hidden' as const,
      },
    };
    mockPatchUserSettings.mockResolvedValueOnce(updated);
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/settings`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({
        notificationPrefs: { sessionReminders: { push: false } },
        privacySettings: { profileVisibility: 'hidden' },
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(updated);
    expect(mockPatchUserSettings).toHaveBeenCalledWith(USER_UUID, {
      notificationPrefs: { sessionReminders: { push: false } },
      privacySettings: { profileVisibility: 'hidden' },
    });
  });

  it('returns 404 when the user does not exist', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const { UserSettingsNotFoundError } = await import('../../services/user-settings.service');
    mockPatchUserSettings.mockRejectedValueOnce(new UserSettingsNotFoundError());
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/settings`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({ privacySettings: { showRealName: false } });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'user_not_found' });
  });
});
