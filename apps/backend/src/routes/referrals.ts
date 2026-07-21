import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { authenticateTrajectoryRequest, requireRiserOrBoth } from '../middleware/trajectory-auth';
import { createRateLimitMiddleware } from '../middleware/rate-limit';
import { sendValidationError } from '../lib/api-errors';
import { referralStatsResponseSchema } from '../contracts/referrals';
import { recordReferralClick, getReferralStats } from '../services/referral.service';

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

const clickRequestSchema = z.object({
  code: z.string().trim().min(1).max(20),
});

export const referralsRouter = Router();

// POST /api/referrals/click — public, no auth. Anonymous click-tracking, so a
// bad/expired code is still a 204 (nothing to attribute yet — attribution only
// happens at signup) rather than a 404 that would let a caller enumerate codes.
referralsRouter.post('/click', createRateLimitMiddleware('referral-click'), asyncRoute(async (req, res) => {
  const parsed = clickRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }
  const ipHash = req.ip ? crypto.createHash('sha256').update(req.ip).digest('hex').slice(0, 16) : undefined;
  await recordReferralClick(parsed.data.code, ipHash);
  res.status(204).end();
}));

// GET /api/referrals/me — the caller's own referral code, link, funnel stats,
// referred-users list, and reward history.
referralsRouter.get('/me', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const stats = await getReferralStats(ctx.userId);
  const validated = referralStatsResponseSchema.safeParse(stats);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }
  res.json(validated.data);
}));
