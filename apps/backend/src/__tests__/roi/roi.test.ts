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

const { mockGetRoi, mockGetDb } = vi.hoisted(() => ({
  mockGetRoi: vi.fn(),
  mockGetDb: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));

vi.mock('../../services/roi.service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../services/roi.service')>();
  return { ...actual, getRoi: mockGetRoi };
});

import express from 'express';
import request from 'supertest';
import { usersRouter } from '../../routes/users';
import type { RoiResponse } from '../../contracts/roi';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

function makeAuthDb(opts: {
  userType?: 'riser' | 'lifter' | 'both';
  plan?: string;
} = {}) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: USER_ID,
              clerk_id: 'clerk_1',
              plan: opts.plan ?? 'rise',
              user_type: opts.userType ?? 'riser',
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

function fullRoi(plan: RoiResponse['plan'] = 'rise'): RoiResponse {
  return {
    plan,
    currency: 'INR',
    isGated: false,
    totalValueInr: 120_000,
    thisMonthInr: 35_000,
    milestoneContributionInr: 120_000,
    sessionsContributionInr: 0,
    stageContributionInr: 0,
    breakdown: [
      { source: 'milestone', label: 'Milestone Completions', valueInr: 120_000 },
      { source: 'session', label: 'Session Outcomes', valueInr: 0 },
      { source: 'stage', label: 'Stage Progression', valueInr: 0 },
    ],
    history: [
      {
        id: 'ms_abc',
        date: '2026-04-18T00:00:00.000Z',
        label: 'SQL Basics',
        source: 'milestone',
        valueInr: 15_000,
      },
    ],
    periodComparison: {
      currentInr: 35_000,
      previousInr: 20_000,
      deltaInr: 15_000,
      deltaPct: 75,
    },
  };
}

describe('GET /api/users/:id/roi', () => {
  it('returns 401 without auth headers', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const res = await request(buildApp()).get(`/api/users/${USER_ID}/roi`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('returns 400 for a non-uuid id', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const res = await request(buildApp())
      .get('/api/users/not-a-uuid/roi')
      .set('x-lyftrr-test-user-id', USER_ID);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid_user_id' });
  });

  it('returns 403 when requesting another user\'s roi', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const res = await request(buildApp())
      .get(`/api/users/${OTHER_ID}/roi`)
      .set('x-lyftrr-test-user-id', USER_ID);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'forbidden' });
  });

  it('returns 403 for lifter-only users', async () => {
    mockGetDb.mockReturnValue(makeAuthDb({ userType: 'lifter' }));
    const res = await request(buildApp())
      .get(`/api/users/${USER_ID}/roi`)
      .set('x-lyftrr-test-user-id', USER_ID);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'riser_only' });
  });

  it('returns 404 when no trajectory exists', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetRoi.mockResolvedValueOnce(null);
    const res = await request(buildApp())
      .get(`/api/users/${USER_ID}/roi`)
      .set('x-lyftrr-test-user-id', USER_ID);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'no_trajectory' });
  });

  it('returns the full payload for a paid riser', async () => {
    mockGetDb.mockReturnValue(makeAuthDb({ plan: 'rise' }));
    mockGetRoi.mockResolvedValueOnce(fullRoi('rise'));
    const res = await request(buildApp())
      .get(`/api/users/${USER_ID}/roi`)
      .set('x-lyftrr-test-user-id', USER_ID);
    expect(res.status).toBe(200);
    expect(res.body.totalValueInr).toBe(120_000);
    expect(res.body.breakdown).toHaveLength(3);
    expect(res.body.periodComparison.deltaPct).toBe(75);
  });

  it('accepts a both-type user', async () => {
    mockGetDb.mockReturnValue(makeAuthDb({ userType: 'both' }));
    mockGetRoi.mockResolvedValueOnce(fullRoi('rise'));
    const res = await request(buildApp())
      .get(`/api/users/${USER_ID}/roi`)
      .set('x-lyftrr-test-user-id', USER_ID);
    expect(res.status).toBe(200);
  });
});
