import { describe, it, expect } from 'vitest';
import express from 'express';
import supertest from 'supertest';
import { createRateLimitMiddleware } from '../../middleware/rate-limit';

// T052 (updated for DRIFT-081 3x bump): 301st request to general API endpoint within 60s returns 429

describe('general rate limit middleware', () => {
  it('returns 429 on the 301st request within 60s from authenticated user', async () => {
    const app = express();
    app.use('/api', createRateLimitMiddleware('general-auth'));
    app.get('/api/test', (_req, res) => res.json({ ok: true }));

    // Make 300 requests
    for (let i = 0; i < 300; i++) {
      const res = await supertest(app)
        .get('/api/test')
        .set('X-User-Id', 'user-rate-test');
      expect(res.status).toBe(200);
    }

    // 301st should be rate-limited
    const res = await supertest(app)
      .get('/api/test')
      .set('X-User-Id', 'user-rate-test');
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });
});
