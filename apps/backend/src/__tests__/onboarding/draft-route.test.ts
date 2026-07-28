import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockGetDb, mockUpsertDraft, mockGetDraft, mockVerifyToken } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
  mockUpsertDraft: vi.fn(),
  mockGetDraft: vi.fn(),
  mockVerifyToken: vi.fn().mockResolvedValue({ sub: 'clerk_user_1' }),
}));

vi.mock('../../services/onboarding-draft.service', () => ({
  upsertOnboardingDraft: mockUpsertDraft,
  getOnboardingDraft: mockGetDraft,
}));

vi.mock('../../db', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../db')>();
  return {
    ...original,
    getDb: mockGetDb,
  };
});

vi.mock('@clerk/backend', () => ({
  verifyToken: mockVerifyToken,
}));

import { onboardingRouter } from '../../routes/onboarding';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/onboarding', onboardingRouter);
  return app;
}

function makeUserLookupDb(userRow = { id: 'db-user-1' } as { id: string } | null) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(userRow ? [userRow] : []),
        }),
      }),
    }),
  };
}

describe('onboarding draft routes', () => {
  beforeEach(() => {
    mockGetDb.mockReset();
    mockUpsertDraft.mockReset();
    mockGetDraft.mockReset();
  });

  it('PATCH /api/onboarding/riser/draft upserts a draft for a known user', async () => {
    mockGetDb.mockReturnValue(makeUserLookupDb());
    mockUpsertDraft.mockResolvedValue({
      currentStep: 2,
      fieldValues: { current_role: 'Engineer' },
      lastUpdated: new Date('2026-05-11T10:30:00.000Z'),
    });

    const app = buildApp();
    const res = await request(app)
      .patch('/api/onboarding/riser/draft')
      .set('authorization', 'Bearer test-token')
      .send({
        userId: 'clerk_user_1',
        currentStep: 2,
        fieldValues: { current_role: 'Engineer' },
      });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      draft: {
        flow: 'riser',
        currentStep: 2,
        fieldValues: { current_role: 'Engineer' },
      },
    });
    expect(mockUpsertDraft).toHaveBeenCalledWith(
      expect.anything(),
      'db-user-1',
      'riser',
      2,
      { current_role: 'Engineer' }
    );
  });

  it('GET /api/onboarding/lifter/draft returns the saved draft state', async () => {
    mockGetDb.mockReturnValue(makeUserLookupDb());
    mockGetDraft.mockResolvedValue({
      currentStep: 3,
      fieldValues: { bio: 'Mentor bio' },
      lastUpdated: new Date('2026-05-11T10:45:00.000Z'),
    });

    const app = buildApp();
    const res = await request(app)
      .get('/api/onboarding/lifter/draft')
      .set('authorization', 'Bearer test-token')
      .query({ userId: 'clerk_user_1' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      draft: {
        flow: 'lifter',
        currentStep: 3,
        fieldValues: { bio: 'Mentor bio' },
      },
    });
    expect(mockGetDraft).toHaveBeenCalledWith(expect.anything(), 'db-user-1', 'lifter');
  });

  it('rejects invalid flow values', async () => {
    mockGetDb.mockReturnValue(makeUserLookupDb());

    const app = buildApp();
    const res = await request(app)
      .patch('/api/onboarding/both/draft')
      .set('authorization', 'Bearer test-token')
      .send({
        userId: 'clerk_user_1',
        currentStep: 1,
        fieldValues: {},
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_flow');
  });
});
