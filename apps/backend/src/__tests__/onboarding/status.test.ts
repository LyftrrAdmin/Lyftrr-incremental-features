import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockGetDb } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));

import { onboardingRouter } from '../../routes/onboarding';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/onboarding', onboardingRouter);
  return app;
}

function makeDb(consentRows: unknown[], verRows: unknown[]) {
  let callCount = 0;
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockImplementation(() => {
          callCount++;
          return Promise.resolve(callCount === 1 ? verRows : consentRows);
        }),
      }),
    }),
  };
}

describe('GET /api/onboarding/status', () => {
  it('new user — returns onboardingComplete: false', async () => {
    mockGetDb.mockReturnValue(makeDb([], []));
    const app = buildApp();
    const res = await request(app)
      .get('/api/onboarding/status')
      .set('x-lyftrr-test-user-id', 'user-new');
    expect(res.status).toBe(200);
    expect(res.body.onboardingComplete).toBe(false);
  });

  it('Riser post-onboarding — onboardingComplete: true, verificationStatus: null', async () => {
    mockGetDb.mockReturnValue(makeDb(
      [{ id: 'c1', consent_given: true }],
      []
    ));
    const app = buildApp();
    const res = await request(app)
      .get('/api/onboarding/status')
      .set('x-lyftrr-test-user-id', 'user-riser');
    expect(res.body.onboardingComplete).toBe(true);
    expect(res.body.verificationStatus).toBeNull();
  });

  it('Lifter post-onboarding — onboardingComplete: true, verificationStatus: pending', async () => {
    mockGetDb.mockReturnValue(makeDb(
      [{ id: 'c1', consent_given: true }],
      [{ id: 'v1', status: 'pending', user_id: 'user-lifter' }]
    ));
    const app = buildApp();
    const res = await request(app)
      .get('/api/onboarding/status')
      .set('x-lyftrr-test-user-id', 'user-lifter');
    expect(res.body.onboardingComplete).toBe(true);
    expect(res.body.verificationStatus).toBe('pending');
  });
});
