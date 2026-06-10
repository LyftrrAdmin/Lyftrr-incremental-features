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

const { mockGetUserProfile, mockPatchUserProfile, mockGetDb } = vi.hoisted(() => ({
  mockGetUserProfile: vi.fn(),
  mockPatchUserProfile: vi.fn(),
  mockGetDb: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));

vi.mock('../../services/user-profile.service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../services/user-profile.service')>();
  return {
    ...actual,
    getUserProfile: mockGetUserProfile,
    patchUserProfile: mockPatchUserProfile,
  };
});

import express from 'express';
import request from 'supertest';
import { usersRouter } from '../../routes/users';
import { ProfileSkillValidationError } from '../../services/skills-validation.service';

const USER_UUID = '550e8400-e29b-41d4-a716-446655440000';

const sampleProfile = {
  userId: USER_UUID,
  userType: 'riser' as const,
  name: 'Priya Kapoor',
  photoUrl: null,
  bio: '3-year PM building food delivery experiences.',
  currentRole: 'Product Manager',
  currentCompany: 'Swiggy',
  yearsExperience: '3-5',
  skills: ['product_strategy', 'user_research', 'agile_scrum'],
  expertiseAreas: [],
  keyAchievements: null,
  industry: 'Technology',
  function: 'Product Management',
  targetRole: 'Senior Product Manager',
  careerAmbition: 'Become a Senior PM at a top-tier tech company within 18 months.',
  certifications: [{ name: 'PMP', issuer: 'PMI', year: 2020 }],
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

describe('GET /api/users/:id/profile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 without auth headers', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app).get(`/api/users/${USER_UUID}/profile`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('returns 400 for a non-UUID id', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app)
      .get('/api/users/not-a-uuid/profile')
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_user_id');
  });

  it('returns 403 when requesting another user profile', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const otherId = '660e8400-e29b-41d4-a716-446655440001';
    const res = await request(app)
      .get(`/api/users/${otherId}/profile`)
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'forbidden' });
    expect(mockGetUserProfile).not.toHaveBeenCalled();
  });

  it('returns 404 when the user does not exist', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetUserProfile.mockResolvedValueOnce(null);
    const app = buildApp();
    const res = await request(app)
      .get(`/api/users/${USER_UUID}/profile`)
      .set('x-lyftrr-test-user-id', USER_UUID);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'user_not_found' });
  });

  it('returns full profile for the authenticated user', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetUserProfile.mockResolvedValueOnce(sampleProfile);
    const app = buildApp();
    const res = await request(app)
      .get(`/api/users/${USER_UUID}/profile`)
      .set('x-lyftrr-test-user-id', USER_UUID);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(sampleProfile);
    expect(mockGetUserProfile).toHaveBeenCalledWith(USER_UUID);
  });
});

describe('PATCH /api/users/:id/profile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 without auth headers', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/profile`)
      .send({ bio: 'Updated bio' });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('returns 403 when patching another user profile', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const otherId = '660e8400-e29b-41d4-a716-446655440001';
    const res = await request(app)
      .patch(`/api/users/${otherId}/profile`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({ bio: 'Hacked' });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'forbidden' });
    expect(mockPatchUserProfile).not.toHaveBeenCalled();
  });

  it('returns 400 for invalid request body', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/profile`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({ bio: 'x'.repeat(501) });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_body');
  });

  it('returns 422 for invalid skill keys', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockPatchUserProfile.mockRejectedValueOnce(
      new ProfileSkillValidationError('invalid_skill_keys', 'bad skills', ['fake_skill']),
    );
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/profile`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({ skills: ['fake_skill', 'another_fake', 'third_fake'] });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('invalid_skill_keys');
  });

  it('persists partial updates and returns the updated profile', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const updated = { ...sampleProfile, bio: 'Updated bio text' };
    mockPatchUserProfile.mockResolvedValueOnce(updated);
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/profile`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({ bio: 'Updated bio text' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(updated);
    expect(mockPatchUserProfile).toHaveBeenCalledWith(USER_UUID, { bio: 'Updated bio text' });
  });

  it('returns 404 when the user does not exist', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const { UserProfileNotFoundError } = await import('../../services/user-profile.service');
    mockPatchUserProfile.mockRejectedValueOnce(new UserProfileNotFoundError());
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/profile`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({ name: 'Nobody' });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'user_not_found' });
  });

  it('returns 403 when a riser patches lifter-only fields', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const { RoleFieldForbiddenError } = await import('../../services/user-profile.service');
    mockPatchUserProfile.mockRejectedValueOnce(
      new RoleFieldForbiddenError(['expertiseAreas']),
    );
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/users/${USER_UUID}/profile`)
      .set('x-lyftrr-test-user-id', USER_UUID)
      .send({ expertiseAreas: ['data_pm'] });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'forbidden_fields', fields: ['expertiseAreas'] });
  });
});
