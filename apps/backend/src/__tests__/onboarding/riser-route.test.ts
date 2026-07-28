import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockCompleteRiser, mockRequireConsent, mockVerifyToken } = vi.hoisted(() => ({
  mockCompleteRiser: vi.fn().mockResolvedValue(undefined),
  mockRequireConsent: vi.fn().mockResolvedValue(undefined),
  mockVerifyToken: vi.fn().mockResolvedValue({ sub: 'clerk-1' }),
}));

vi.mock('../../services/onboarding.service', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../services/onboarding.service')>();
  return {
    ...orig,
    requireConsent: mockRequireConsent,
    completeRiserOnboarding: mockCompleteRiser,
  };
});

vi.mock('@clerk/backend', () => ({
  verifyToken: mockVerifyToken,
}));

const { mockGetDb } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
}));

vi.mock('../../db', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../db')>();
  return {
    ...original,
    getDb: mockGetDb,
  };
});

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

describe('POST /api/onboarding/complete — riser path', () => {
  it('returns redirectTo /your-trajectory-matches on success', async () => {
    mockRequireConsent.mockResolvedValue(undefined);
    mockCompleteRiser.mockResolvedValue(undefined);
    mockGetDb.mockReturnValue(makeUserLookupDb());

    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/complete')
      .set('authorization', 'Bearer test-token')
      .send({ path: 'riser', userId: 'user-1', riserData: {} });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, redirectTo: '/your-trajectory-matches' });
    expect(mockCompleteRiser).toHaveBeenCalledWith(expect.anything(), 'db-user-1', {}, expect.anything());
  });

  it('returns 403 when no consent record exists', async () => {
    const { ConsentRequiredError } = await import('../../services/onboarding.service');
    mockRequireConsent.mockRejectedValue(new ConsentRequiredError('user-1', 'onboarding'));
    mockGetDb.mockReturnValue(makeUserLookupDb());

    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/complete')
      .set('authorization', 'Bearer test-token')
      .send({ path: 'riser', userId: 'user-1' });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('consent_required');
  });
});
