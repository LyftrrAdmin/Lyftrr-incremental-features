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
import {
  getLatestPulseInsight,
  maybeGeneratePulseInsight,
  toDashboardPulseNudge,
} from '../services/pulse.service';
import {
  pulseCheckinRequestSchema,
  pulseCheckinResponseSchema,
} from '../contracts/pulse';
import {
  getLatestPulseCheckin,
  submitPulseCheckin,
} from '../services/pulse-checkin.service';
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
  // ROI summary (4), upcoming sessions (5), and the latest generated Pulse
  // insight (3) — a cheap indexed read, generation itself happens
  // fire-and-forget below so it never blocks this response.
  const [{ trajectoryProgress, roiSummary, upcomingSessions }, latestPulseRow] =
    await Promise.all([
      getDashboardData(ctx.userId, plan),
      getLatestPulseInsight(ctx.userId),
    ]);

  // Placeholder payload — Lifter matching engine not built yet.
  const lifterRecs: LifterRec[] = [];
  const pulseNudge: PulseNudge = latestPulseRow
    ? toDashboardPulseNudge(latestPulseRow)
    : null;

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
  // Fire-and-forget: generate the next Pulse insight if today's isn't ready
  // yet — never blocks this response; the next dashboard load picks it up.
  void maybeGeneratePulseInsight(ctx.userId, plan, latestPulseRow, {
    trajectoryProgress: body.trajectoryProgress,
    upcomingSessions: body.upcomingSessions,
  }).catch(() => undefined);
});

// GET /api/dashboard/pulse/check-in — latest monthly pulse check-in for the caller.
dashboardRouter.get('/pulse/check-in', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const latest = await getLatestPulseCheckin(ctx.userId);
  res.json({ checkin: latest });
});

// POST /api/dashboard/pulse/check-in — persist this month's energy / life-change answers.
dashboardRouter.post('/pulse/check-in', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const parsed = pulseCheckinRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_body', issues: parsed.error.issues });
    return;
  }

  const saved = await submitPulseCheckin(ctx.userId, parsed.data);
  const validated = pulseCheckinResponseSchema.safeParse(saved);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }
  res.status(201).json(validated.data);
});
