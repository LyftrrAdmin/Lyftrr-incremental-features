import { Router, type Request, type Response } from 'express';
import {
  authenticateTrajectoryRequest,
  requireRiserOrBoth,
} from '../middleware/trajectory-auth';
import { businessLogger } from '../lib/business-log';
import { PLAN_LIMITS } from '@lyftrr/constants';
import { planSlugSchema, type PlanSlug } from '../contracts/trajectory';
import { getDashboardData } from '../services/dashboard.service';
import { maybeStaleFocusRefresh } from '../services/trajectory-job-processor';
import type {
  DashboardGates,
  DashboardResponse,
} from '../contracts/dashboard';

type LifterRec = DashboardResponse['lifterRecs'][number];
type PulseNudge = DashboardResponse['pulseNudge'];

export const dashboardRouter = Router();

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

/**
 * Discover (free) is the only gated tier — Rise and Accelerate get full
 * payloads. Lifter recommendations are stripped entirely (the matching
 * engine is a paid feature).
 *
 * For the Pulse nudge we REDACT the real content server-side rather than
 * relying on the `blurred` flag alone: a CSS blur is cosmetic, so shipping
 * the real title/body/tags would let a Discover user read the insight
 * straight from the network payload. We send only a locked teaser shell
 * plus `blurred: true` so the frontend renders the upgrade CTA.
 */
function gateLifterRecs(plan: PlanSlug, recs: LifterRec[]): LifterRec[] {
  return plan === 'discover' ? [] : recs;
}

function gatePulseNudge(plan: PlanSlug, nudge: PulseNudge): PulseNudge {
  if (!nudge) return null;
  if (plan !== 'discover') return { ...nudge, blurred: false };
  return {
    id: nudge.id,
    title: 'Pulse insight',
    body: '',
    tags: [],
    blurred: true,
  };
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

  // Real, data-backed cards fetched in parallel: trajectory progress (1),
  // ROI summary (4) and upcoming sessions (5).
  const { trajectoryProgress, roiSummary, upcomingSessions } =
    await getDashboardData(ctx.userId, plan);

  // Placeholder payloads (Lifter matching + Pulse content engines not built
  // yet; the activity model is also pending).
  const lifterRecs: LifterRec[] = [];
  const pulseNudge: PulseNudge = null;

  const body: DashboardResponse = {
    plan,
    gates: computeGates(plan),
    trajectoryProgress,
    lifterRecs: gateLifterRecs(plan, lifterRecs),
    pulseNudge: gatePulseNudge(plan, pulseNudge),
    roiSummary,
    upcomingSessions,
    recentActivity: [],
  };

  businessLogger(req)?.info({
    event: 'dashboard.fetched',
    userId: ctx.userId,
    plan: ctx.plan,
  });
  res.json(body);
  // Fire-and-forget refresh if thisWeekActions are stale.
  if (body.trajectoryProgress) {
    const refreshOn = body.trajectoryProgress.thisWeekActionsRefreshOn
      ? new Date(body.trajectoryProgress.thisWeekActionsRefreshOn)
      : null;
    maybeStaleFocusRefresh(ctx.userId, refreshOn);
  }
});
