import { Router, type Request, type Response } from 'express';
import {
  authenticateTrajectoryRequest,
  requireRiserOrBoth,
} from '../middleware/trajectory-auth';
import { businessLogger } from '../lib/business-log';
import { PLAN_LIMITS } from '@lyftrr/constants';
import { planSlugSchema, type PlanSlug } from '../contracts/trajectory';
import type {
  DashboardGates,
  DashboardResponse,
} from '../contracts/dashboard';

export const dashboardRouter = Router();

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

/** Tier gates derived purely from the user's plan. Limits come from PLAN_LIMITS. */
function computeGates(plan: PlanSlug): DashboardGates {
  const isAccelerate = plan === 'accelerate';
  return {
    communityAccess: isAccelerate,
    lifterBooking: isAccelerate,
    pulseInsightsLimit: PLAN_LIMITS[plan].pulseInsightsPerWeek,
  };
}

// GET /api/dashboard — aggregated Riser home (W16). Riser/both only.
dashboardRouter.get('/', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';

  const body: DashboardResponse = {
    plan,
    gates: computeGates(plan),
    trajectoryProgress: null,
    lifterRecs: [],
    pulseNudge: null,
    roiSummary: null,
    upcomingSessions: [],
    recentActivity: [],
  };

  businessLogger(req)?.info({
    event: 'dashboard.fetched',
    userId: ctx.userId,
    plan: ctx.plan,
  });
  res.json(body);
});
