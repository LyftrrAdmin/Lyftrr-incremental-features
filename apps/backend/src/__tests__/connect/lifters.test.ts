import { describe, expect, it, vi } from 'vitest';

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

const { mockGetLifters, mockGetLifterProfile, mockGetDb } = vi.hoisted(() => ({
  mockGetLifters: vi.fn(),
  mockGetLifterProfile: vi.fn(),
  mockGetDb: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));

// routes/connect.ts calls lib/plan-features.ts's hasFeature() directly
// (replacing a hardcoded `ctx.plan === 'discover'` check — 2026-08-26, see
// DRIFT-066) — that reads Redis before ever touching the DB. Without this
// mock, getRedisClient() opens a real connection to the REDIS_URL set above
// with nothing listening, hanging every test in this file until timeout.
// Same fixture/pattern as connect-lifters.service.test.ts.
const PLAN_FEATURES_CACHE_FIXTURE = JSON.stringify({
  discover: { session_limit: 1, gates: { lifterBooking: false, communityAccess: false, milestoneTracking: false, roiSummary: false, roadmapDetail: false, trajectoryDetail: false, trajectoryRefinement: false, pulseInsights: false }, refinement_limit: 0, refinement_cooldown_days: 0, pulse_insights_per_week: 0 },
  'rise-monthly': { session_limit: 4, gates: { lifterBooking: true, communityAccess: false, milestoneTracking: true, roiSummary: true, roadmapDetail: true, trajectoryDetail: true, trajectoryRefinement: true, pulseInsights: true }, refinement_limit: 5, refinement_cooldown_days: 7, pulse_insights_per_week: 3 },
  'accelerate-monthly': { session_limit: null, gates: { lifterBooking: true, communityAccess: true, milestoneTracking: true, roiSummary: true, roadmapDetail: true, trajectoryDetail: true, trajectoryRefinement: true, pulseInsights: true }, refinement_limit: null, refinement_cooldown_days: 0, pulse_insights_per_week: null },
});
vi.mock('../../lib/redis', () => ({
  getRedisClient: () => ({
    get: vi.fn().mockResolvedValue(PLAN_FEATURES_CACHE_FIXTURE),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  }),
}));

vi.mock('../../services/connect-lifters.service', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../services/connect-lifters.service')
    >();
  return {
    ...actual,
    getLifters: mockGetLifters,
    getLifterProfile: mockGetLifterProfile,
  };
});

import express from 'express';
import request from 'supertest';
import { connectRouter } from '../../routes/connect';

function makeAuthDb(
  userType: 'riser' | 'lifter' | 'both' = 'riser',
  plan = 'rise',
) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: 'user-riser',
              clerk_id: 'clerk_1',
              plan,
              user_type: userType,
              account_status: 'active',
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
  app.use('/api/connect', connectRouter);
  return app;
}

const LIFTER_UUID = '550e8400-e29b-41d4-a716-446655440000';

const sampleProfile = {
  lifter_id:        LIFTER_UUID,
  name:             'Arun Kumar',
  photo_url:        null,
  title:            'Sr. Product Manager, Google India',
  bio:              'I help early-career engineers grow into senior roles.',
  linkedin_url:     'https://linkedin.com/in/arun-kumar',
  industry:         'Technology',
  years_experience: '10-15',
  expertise_tags:   ['data_pm', 'ab_testing', 'sql'],
  key_achievements: 'Led PM team at Google for 5 years.',
  certifications:   [{ name: 'PMP', issuer: 'PMI', year: 2020 }],
  verified:         true,
  session_count:    47,
  rating:           null,
  review_count:     0,
  reputation_score:  null,
  reputation_status: 'insufficient_data',
  bookable:         false,
  is_own_profile:   false,
  offerings: [
    {
      id:               '660e8400-e29b-41d4-a716-446655440001',
      title:            'SQL for PMs Bootcamp',
      category:         'skill_coaching',
      duration_minutes: 60,
      price_inr:        1500,
      description:      'Hands-on SQL session tailored to your PM use case.',
      delivery_format:  'video_call',
    },
  ],
  match: {
    score: 78,
    covered_skills: ['sql', 'data_pm'],
    needed_count: 3,
    journey_fit: 0.6,
    lifter_current_title: 'Senior Product Manager',
  },
};

const sampleResponse = {
  lifters: [
    {
      lifter_id: LIFTER_UUID,
      name: 'Arun Kumar',
      title: 'Sr. Product Manager, Google India',
      bio: 'I help early-career engineers grow into senior roles.',
      years_experience: '6-10',
      expertise_tags: ['data_pm', 'ab_testing'],
      rating: null,
      review_count: 0,
      price: { min_inr: 1200, max_inr: 2500 },
      photo_url: null,
      bookable: false,
      match_score: null,
    },
  ],
  total: 24,
  page: 1,
  limit: 3,
};

describe('GET /api/connect/lifters', () => {
  it('returns 401 without auth headers', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app).get('/api/connect/lifters');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('returns 403 for lifter-only users', async () => {
    mockGetDb.mockReturnValue(makeAuthDb('lifter'));
    const app = buildApp();
    const res = await request(app)
      .get('/api/connect/lifters')
      .set('x-lyftrr-test-user-id', 'user-riser');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'riser_only' });
  });

  it('returns paginated lifter cards for authenticated riser', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetLifters.mockResolvedValueOnce(sampleResponse);
    const app = buildApp();
    const res = await request(app)
      .get('/api/connect/lifters?page=1&limit=3')
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(24);
    expect(res.body.lifters).toHaveLength(1);
    expect(res.body.lifters[0].match_score).toBeNull();
    expect(res.body.lifters[0].price).toEqual({ min_inr: 1200, max_inr: 2500 });
    expect(mockGetLifters).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-riser', userType: 'riser' }),
      { page: 1, limit: 3, sort: 'relevance' },
    );
  });

  it('allows dual users', async () => {
    mockGetDb.mockReturnValue(makeAuthDb('both'));
    mockGetLifters.mockResolvedValueOnce({
      ...sampleResponse,
      lifters: [],
      total: 0,
    });
    const app = buildApp();
    const res = await request(app)
      .get('/api/connect/lifters')
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(res.status).toBe(200);
  });

  it('returns 400 for invalid query params', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app)
      .get('/api/connect/lifters?page=0')
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_query');
  });

  it('forwards filter params to getLifters', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetLifters.mockResolvedValueOnce({ ...sampleResponse, lifters: [], total: 0 });
    const app = buildApp();
    await request(app)
      .get('/api/connect/lifters?industry=Technology&experience=6-10&price_max=2000')
      .set('x-lyftrr-test-user-id', 'user-riser');

    // industry/experience are multi-select now — a single bare value still works,
    // normalized to a one-element array by the contract schema.
    expect(mockGetLifters).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ industry: ['Technology'], experience: ['6-10'], price_max: 2000 }),
    );
  });

  it('forwards multiple industry/experience values (comma-separated or repeated) as arrays', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetLifters.mockResolvedValueOnce({ ...sampleResponse, lifters: [], total: 0 });
    const app = buildApp();
    await request(app)
      .get('/api/connect/lifters?industry=Technology,Finance&experience=0-2&experience=3-5')
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(mockGetLifters).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        industry: ['Technology', 'Finance'],
        experience: ['0-2', '3-5'],
      }),
    );
  });

  it('forwards a trimmed keyword query to getLifters', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetLifters.mockResolvedValueOnce({ ...sampleResponse, lifters: [], total: 0 });
    const app = buildApp();
    await request(app)
      .get('/api/connect/lifters?q=%20%20Product%20Manager%20%20')
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(mockGetLifters).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ q: 'Product Manager' }),
    );
  });

  it('treats a blank keyword query as no filter (not a 400)', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetLifters.mockResolvedValueOnce(sampleResponse);
    const app = buildApp();
    const res = await request(app)
      .get('/api/connect/lifters?q=%20%20')
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(res.status).toBe(200);
    expect(mockGetLifters).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ q: expect.anything() }),
    );
  });

  it('rejects a keyword query that exceeds the length cap', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app)
      .get(`/api/connect/lifters?q=${'a'.repeat(101)}`)
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_query');
  });
});

describe('GET /api/connect/lifters/:id', () => {
  it('returns 401 without auth headers', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app).get(`/api/connect/lifters/${LIFTER_UUID}`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('returns 403 for lifter-only users', async () => {
    mockGetDb.mockReturnValue(makeAuthDb('lifter'));
    const app = buildApp();
    const res = await request(app)
      .get(`/api/connect/lifters/${LIFTER_UUID}`)
      .set('x-lyftrr-test-user-id', 'user-riser');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'riser_only' });
  });

  it('returns 400 for a non-UUID id', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app)
      .get('/api/connect/lifters/not-a-uuid')
      .set('x-lyftrr-test-user-id', 'user-riser');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_lifter_id');
  });

  it('returns 404 when the lifter does not exist', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetLifterProfile.mockResolvedValueOnce(null);
    const app = buildApp();
    const res = await request(app)
      .get(`/api/connect/lifters/${LIFTER_UUID}`)
      .set('x-lyftrr-test-user-id', 'user-riser');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('lifter_not_found');
  });

  it('returns full profile for an authenticated riser', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetLifterProfile.mockResolvedValueOnce(sampleProfile);
    const app = buildApp();
    const res = await request(app)
      .get(`/api/connect/lifters/${LIFTER_UUID}`)
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(res.status).toBe(200);
    expect(res.body.lifter_id).toBe(LIFTER_UUID);
    expect(res.body.name).toBe('Arun Kumar');
    expect(res.body.verified).toBe(true);
    expect(res.body.session_count).toBe(47);
    expect(res.body.offerings).toHaveLength(1);
    expect(res.body.offerings[0].price_inr).toBe(1500);
    expect(res.body.certifications).toEqual([{ name: 'PMP', issuer: 'PMI', year: 2020 }]);
  });

  it('allows dual (both) users to view a profile', async () => {
    mockGetDb.mockReturnValue(makeAuthDb('both'));
    mockGetLifterProfile.mockResolvedValueOnce(sampleProfile);
    const app = buildApp();
    const res = await request(app)
      .get(`/api/connect/lifters/${LIFTER_UUID}`)
      .set('x-lyftrr-test-user-id', 'user-riser');
    expect(res.status).toBe(200);
  });

  it('calls getLifterProfile with the correct lifter id', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetLifterProfile.mockResolvedValueOnce(sampleProfile);
    const app = buildApp();
    await request(app)
      .get(`/api/connect/lifters/${LIFTER_UUID}`)
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(mockGetLifterProfile).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-riser' }),
      LIFTER_UUID,
    );
  });
});
