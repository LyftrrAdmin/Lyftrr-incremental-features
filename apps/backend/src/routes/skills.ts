import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getRedisClient } from '../lib/redis';
import { sendValidationError } from '../lib/api-errors';
import { createRateLimitMiddleware } from '../middleware/rate-limit';
import { authenticateTrajectoryRequest } from '../middleware/trajectory-auth';
import { searchSkillsFromCache } from '../services/skills-catalog.service';

export const skillsRouter = Router();

skillsRouter.use(createRateLimitMiddleware('skills-search'));

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

const SearchQuerySchema = z.object({
  q: z.string().optional().default(''),
  limit: z.coerce.number().int().min(1).max(20).optional().default(12),
});

// GET /api/skills/search?q=react&limit=12
// Auth: Authorization: Bearer <clerk_session_token> (or x-clerk-user-id in trusted proxy setups).
// Read path: Redis catalog only (no DB).
skillsRouter.get('/search', async (req, res) => {
  const auth = await authOr401(req, res);
  if (!auth) return;

  const parsed = SearchQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_query', parsed.error.flatten());
    return;
  }

  const { q, limit } = parsed.data;
  const trimmed = q.trim();

  if (trimmed.length > 0 && trimmed.length < 2) {
    res.status(400).json({ error: 'query_too_short', message: 'Search query must be at least 2 characters' });
    return;
  }

  if (trimmed.length > 50) {
    res.status(400).json({ error: 'query_too_long', message: 'Search query must be at most 50 characters' });
    return;
  }

  try {
    const result = await searchSkillsFromCache(getRedisClient(), trimmed, limit);
    if (!result) {
      res.status(503).json({
        error: 'skills_catalog_unavailable',
        message: 'Skills catalog is not loaded. Try again shortly.',
      });
      return;
    }

    res.json({ version: result.version, results: result.results });
  } catch (err) {
    console.error('[skills] search failed', err);
    res.status(503).json({
      error: 'skills_catalog_unavailable',
      message: 'Skills search is temporarily unavailable',
    });
  }
});
