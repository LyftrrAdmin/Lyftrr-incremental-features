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

const { mockGetRoadmap, mockGetDb } = vi.hoisted(() => ({
  mockGetRoadmap: vi.fn(),
  mockGetDb: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));

vi.mock('../../services/roadmap.service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../services/roadmap.service')>();
  return {
    ...actual,
    getRoadmap: mockGetRoadmap,
  };
});

import express from 'express';
import request from 'supertest';
import { roadmapRouter } from '../../routes/roadmap';

function makeAuthDb(userType: 'riser' | 'lifter' = 'riser') {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: 'user-riser',
              clerk_id: 'clerk_1',
              plan: 'rise',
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
  app.use('/api/trajectory/roadmap', roadmapRouter);
  return app;
}

describe('GET /api/trajectory/roadmap', () => {
  it('returns 401 without auth headers', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    const app = buildApp();
    const res = await request(app).get('/api/trajectory/roadmap');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('returns 403 for lifter-only users', async () => {
    mockGetDb.mockReturnValue(makeAuthDb('lifter'));
    const app = buildApp();
    const res = await request(app)
      .get('/api/trajectory/roadmap')
      .set('x-lyftrr-test-user-id', 'user-riser');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'riser_only' });
  });

  it('returns 404 when no trajectory exists', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetRoadmap.mockResolvedValueOnce(null);
    const app = buildApp();
    const res = await request(app)
      .get('/api/trajectory/roadmap')
      .set('x-lyftrr-test-user-id', 'user-riser');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'no_trajectory' });
  });

  it('returns roadmap payload for authenticated riser', async () => {
    mockGetDb.mockReturnValue(makeAuthDb());
    mockGetRoadmap.mockResolvedValueOnce({
      pathName: 'PM → Senior PM',
      generatedAt: '2026-03-01T00:00:00.000Z',
      isGated: false,
      summary: {
        totalValueUnlockedInr: 120_000,
        thisMonthInr: 35_000,
        milestonesComplete: 2,
        milestonesTotal: 5,
        currentStageNumber: 2,
        currentStageName: 'Data-Driven PM',
        progressPct: 40,
        timeToNextStageLabel: '',
      },
      stages: [
        {
          id: 's1',
          number: 1,
          name: 'Foundations',
          timelineLabel: 'Month 1-2',
          status: 'completed',
          stageCompletionPct: 100,
          milestones: [],
          skillGaps: {
            have: [{ name: 'Product Thinking' }],
            need: [],
          },
          blockers: [],
        },
        {
          id: 's2',
          number: 2,
          name: 'Data-Driven PM',
          timelineLabel: 'Month 3-6',
          status: 'active',
          stageCompletionPct: 50,
          milestones: [
            {
              id: 'ms_abc',
              name: 'SQL Advanced',
              completionCriteria: 'Master complex queries',
              status: 'in_progress',
              completionPercent: 50,
              careerValueInr: 25_000,
              completedAt: null,
            },
          ],
          skillGaps: {
            have: [{ name: 'Data Visualization' }],
            need: [{ name: 'SQL Advanced' }, { name: 'A/B Testing' }],
          },
          blockers: [],
        },
      ],
    });

    const app = buildApp();
    const res = await request(app)
      .get('/api/trajectory/roadmap')
      .set('x-lyftrr-test-user-id', 'user-riser');

    expect(res.status).toBe(200);
    expect(res.body.pathName).toBe('PM → Senior PM');
    expect(res.body.summary.milestonesComplete).toBe(2);
    expect(res.body.stages[1].milestones).toHaveLength(1);
  });
});
