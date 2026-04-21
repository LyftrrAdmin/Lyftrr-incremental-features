import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { onboardingRouter } from '../../routes/onboarding';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/onboarding', onboardingRouter);
  return app;
}

describe('POST /api/onboarding/parse-resume', () => {
  it('returns role, company, and skills array', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/parse-resume')
      .set('content-type', 'application/json')
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('role');
    expect(res.body).toHaveProperty('company');
    expect(Array.isArray(res.body.skills)).toBe(true);
    expect(res.body.skills.length).toBeGreaterThan(0);
  });

  it('returned skills contains strings only', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/parse-resume')
      .send({});

    expect(res.body.skills.every((s: unknown) => typeof s === 'string')).toBe(true);
  });
});
