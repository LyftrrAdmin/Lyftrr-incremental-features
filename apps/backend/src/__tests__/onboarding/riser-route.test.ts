import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockCompleteRiser, mockRequireConsent } = vi.hoisted(() => ({
  mockCompleteRiser: vi.fn().mockResolvedValue(undefined),
  mockRequireConsent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/onboarding.service', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../services/onboarding.service')>();
  return {
    ...orig,
    requireConsent: mockRequireConsent,
    completeRiserOnboarding: mockCompleteRiser,
  };
});

vi.mock('../../db', () => ({
  getDb: vi.fn().mockReturnValue({}),
}));

import { onboardingRouter } from '../../routes/onboarding';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/onboarding', onboardingRouter);
  return app;
}

describe('POST /api/onboarding/complete — riser path', () => {
  it('returns redirectTo /rise/loading on success', async () => {
    mockRequireConsent.mockResolvedValue(undefined);
    mockCompleteRiser.mockResolvedValue(undefined);

    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/complete')
      .send({ path: 'riser', userId: 'user-1', riserData: {} });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, redirectTo: '/rise/loading' });
  });

  it('returns 403 when no consent record exists', async () => {
    const { ConsentRequiredError } = await import('../../services/onboarding.service');
    mockRequireConsent.mockRejectedValue(new ConsentRequiredError('user-1', 'onboarding'));

    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/complete')
      .send({ path: 'riser', userId: 'user-1' });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('consent_required');
  });
});
