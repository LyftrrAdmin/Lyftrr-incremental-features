import { Router, type Request, type Response } from 'express';
import { authenticateTrajectoryRequest } from '../middleware/trajectory-auth';
import { recordGamificationEvent } from '../services/gamification.service';
import { gamificationEventRequestSchema } from '../contracts/gamification';
import { sendValidationError } from '../lib/api-errors';
import { createRateLimitMiddleware } from '../middleware/rate-limit';

export const gamificationRouter = Router();

gamificationRouter.use(createRateLimitMiddleware('gamification'));

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

gamificationRouter.post('/event', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const parsed = gamificationEventRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_event', parsed.error.flatten());
    return;
  }

  const { event_type, entity_id } = parsed.data;
  const result = await recordGamificationEvent(ctx.userId, event_type, entity_id);
  res.status(200).json({
    celebration_type: result.celebrationType,
    badges_earned: result.badgesEarned,
  });
});
