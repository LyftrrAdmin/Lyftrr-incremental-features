import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import supertest from 'supertest';
import { createRateLimitMiddleware } from '../../middleware/rate-limit';

// T051 (updated for DRIFT-081 3x bump): 16th auth request within 60s from same IP returns 429 with Retry-After

describe('auth rate limit middleware', () => {
  let app: express.Application;

  beforeEach(() => {
    app = express();
    app.use('/api/auth', createRateLimitMiddleware('auth'));
    app.post('/api/auth/test', (_req, res) => res.json({ ok: true }));
  });

  it('allows the first 15 requests within the window', async () => {
    for (let i = 0; i < 15; i++) {
      const res = await supertest(app)
        .post('/api/auth/test')
        .set('X-Forwarded-For', '10.0.0.1');
      expect(res.status).toBe(200);
    }
  });

  it('returns 429 on the 16th request within 60s from same IP', async () => {
    const agent = supertest(app);
    for (let i = 0; i < 15; i++) {
      await agent.post('/api/auth/test').set('X-Forwarded-For', '10.0.0.2');
    }
    const res = await agent.post('/api/auth/test').set('X-Forwarded-For', '10.0.0.2');
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });
});
