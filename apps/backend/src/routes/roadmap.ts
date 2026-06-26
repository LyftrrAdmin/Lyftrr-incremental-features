import { Router, type Request, type Response } from 'express';
import {
  authenticateTrajectoryRequest,
  requireRiserOrBoth,
} from '../middleware/trajectory-auth';
import { businessLogger } from '../lib/business-log';
import { roadmapResponseSchema } from '../contracts/roadmap';
import { getRoadmap } from '../services/roadmap.service';

export const roadmapRouter = Router();

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

// GET /api/trajectory/roadmap — Rise trajectory tracking (stages, milestones, skill gaps).
roadmapRouter.get('/', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const body = await getRoadmap(ctx);
  if (!body) {
    res.status(404).json({ error: 'no_trajectory' });
    return;
  }

  const parsed = roadmapResponseSchema.safeParse(body);
  if (!parsed.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }

  businessLogger(req)?.info({
    event: 'roadmap.fetched',
    userId: ctx.userId,
    plan: ctx.plan,
  });
  res.json(parsed.data);
});
