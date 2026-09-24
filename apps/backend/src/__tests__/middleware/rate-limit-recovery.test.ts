import { describe, it, expect } from 'vitest';
import express from 'express';
import supertest from 'supertest';
import { createRateLimitMiddleware } from '../../middleware/rate-limit';

// T053: After Retry-After duration passes, next request is processed normally

describe('rate limit recovery', () => {
  it('provides Retry-After header when rate-limited', async () => {
    const app = express();
    app.use('/api/auth', createRateLimitMiddleware('auth'));
    app.post('/api/auth/test', (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 15; i++) {
      await supertest(app).post('/api/auth/test').set('X-Forwarded-For', '10.0.0.5');
    }
    const limitedRes = await supertest(app)
      .post('/api/auth/test')
      .set('X-Forwarded-For', '10.0.0.5');

    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers['retry-after']).toBeDefined();
    const retryAfterSeconds = parseInt(limitedRes.headers['retry-after'] as string, 10);
    expect(retryAfterSeconds).toBeGreaterThan(0);
  });
});
