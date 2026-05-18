import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env['DATABASE_URL'] ??= 'postgresql://postgres:postgres@127.0.0.1:5432/lyftrr';
  process.env['REDIS_URL'] ??= 'redis://127.0.0.1:6379';
  process.env['CLERK_SECRET_KEY'] ??= 'sk_test_01234567890123456789012345678901';
  process.env['CLERK_PUBLISHABLE_KEY'] ??= 'pk_test_01234567890123456789012345678901';
  process.env['NODE_ENV'] ??= 'test';
});

import express from 'express';
import request from 'supertest';
import { trajectoryRouter } from '../../routes/trajectory';

describe('trajectory routes auth', () => {
  it('returns 401 without auth headers', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/trajectory', trajectoryRouter);
    const res = await request(app).get('/api/trajectory/paths');
    expect(res.status).toBe(401);
  });
});

/**
 * Full SSE streaming is covered manually (curl/EventSource) or E2E; production paths use Redis pub/sub
 * and must not be replaced by a test-only polling contract.
 */
