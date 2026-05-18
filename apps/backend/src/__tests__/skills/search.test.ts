import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockSearchSkillsFromCache } = vi.hoisted(() => ({
  mockSearchSkillsFromCache: vi.fn(),
}));

vi.mock('../../services/skills-catalog.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/skills-catalog.service')>();
  return {
    ...actual,
    searchSkillsFromCache: mockSearchSkillsFromCache,
  };
});

vi.mock('../../lib/redis', () => ({
  getRedisClient: vi.fn(() => ({})),
}));

import { skillsRouter } from '../../routes/skills';

vi.mock('../../middleware/rate-limit', () => ({
  createRateLimitMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const { mockAuthenticate } = vi.hoisted(() => ({
  mockAuthenticate: vi.fn(),
}));

vi.mock('../../middleware/trajectory-auth', () => ({
  authenticateTrajectoryRequest: mockAuthenticate,
}));

function buildApp() {
  const app = express();
  app.use('/api/skills', skillsRouter);
  return app;
}

const authHeaders = { Authorization: 'Bearer test-token' };

describe('GET /api/skills/search', () => {
  beforeEach(() => {
    mockSearchSkillsFromCache.mockReset();
    mockAuthenticate.mockReset();
    mockAuthenticate.mockResolvedValue({
      userId: 'user-1',
      clerkId: 'clerk-1',
      plan: 'free',
      userType: 'riser',
    });
  });

  it('returns 401 without Authorization header', async () => {
    mockAuthenticate.mockResolvedValue(null);
    const res = await request(buildApp()).get('/api/skills/search').query({ q: 'react' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('unauthorized');
    expect(mockSearchSkillsFromCache).not.toHaveBeenCalled();
  });

  it('returns search results from cache', async () => {
    mockSearchSkillsFromCache.mockResolvedValue({
      version: 1,
      results: [{ key: 'react', label: 'React', category: 'technical' }],
    });

    const res = await request(buildApp())
      .get('/api/skills/search')
      .set(authHeaders)
      .query({ q: 'react' });
    expect(res.status).toBe(200);
    expect(res.body.version).toBe(1);
    expect(res.body.results).toHaveLength(1);
    expect(mockSearchSkillsFromCache).toHaveBeenCalledWith(expect.anything(), 'react', 12);
  });

  it('returns 503 when catalog is not in Redis', async () => {
    mockSearchSkillsFromCache.mockResolvedValue(null);

    const res = await request(buildApp())
      .get('/api/skills/search')
      .set(authHeaders)
      .query({ q: 'python' });
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('skills_catalog_unavailable');
  });

  it('rejects queries shorter than 2 characters', async () => {
    const res = await request(buildApp())
      .get('/api/skills/search')
      .set(authHeaders)
      .query({ q: 'a' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('query_too_short');
    expect(mockSearchSkillsFromCache).not.toHaveBeenCalled();
  });

  it('allows empty query for popular list', async () => {
    mockSearchSkillsFromCache.mockResolvedValue({ version: 1, results: [] });

    const res = await request(buildApp()).get('/api/skills/search').set(authHeaders);
    expect(res.status).toBe(200);
    expect(mockSearchSkillsFromCache).toHaveBeenCalledWith(expect.anything(), '', 12);
  });
});
