import { Router, type Request, type Response } from 'express';
import {
  authenticateTrajectoryRequest,
  requireRiserOrBoth,
} from '../middleware/trajectory-auth';
import { businessLogger } from '../lib/business-log';
import { hasFeature, getPulseInsightsPerWeek, tierThatUnlocks } from '../lib/plan-features';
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
// Reuses the 'lifterBooking' gate for the browsing/recs check too, not a
// separate flag — in every tier's actual design the two have always moved
// together (Discover gets neither, Rise+ gets both), and routes/connect.ts's
// GET /api/connect/lifters browsing gate makes the same choice. Split into
// its own gate key if that ever genuinely diverges.
async function gateLifterRecs(plan: PlanSlug, recs: LifterRec[]): Promise<LifterRec[]> {
  return (await hasFeature(plan, 'lifterBooking')) ? recs : [];
}

async function gatePulseNudge(plan: PlanSlug, nudge: PulseNudge): Promise<PulseNudge> {
  if (!nudge) return null;
  if (await hasFeature(plan, 'pulseInsights')) return { ...nudge, blurred: false };
  return {
    id: nudge.id,
    title: 'Pulse insight',
    body: '',
    tags: [],
    blurred: true,
  };
}

/** Tier gates read from the plans table via lib/plan-features.ts — was
 * hardcoded `plan === 'accelerate'` for both booleans and a separate
 * PLAN_LIMITS constant for the numeric limit; now one source for all three. */
async function computeGates(plan: PlanSlug): Promise<DashboardGates> {
  const [communityAccess, lifterBooking, pulseInsightsLimit, pulseInsightsUnlockTier] = await Promise.all([
    hasFeature(plan, 'communityAccess'),
    hasFeature(plan, 'lifterBooking'),
    getPulseInsightsPerWeek(plan),
    tierThatUnlocks('pulseInsights', plan),
  ]);
  return { communityAccess, lifterBooking, pulseInsightsLimit, pulseInsightsUnlockTier };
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

  const [gates, gatedLifterRecs, gatedPulseNudge] = await Promise.all([
    computeGates(plan),
    gateLifterRecs(plan, lifterRecs),
    gatePulseNudge(plan, pulseNudge),
  ]);

  const body: DashboardResponse = {
    plan,
    gates,
    trajectoryProgress,
    lifterRecs: gatedLifterRecs,
    pulseNudge: gatedPulseNudge,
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

  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  const [latest, isGated, unlockTier] = await Promise.all([
    getLatestPulseCheckin(ctx.userId),
    hasFeature(plan, 'pulseInsights').then((has) => !has),
    tierThatUnlocks('pulseInsights', plan),
  ]);
  res.json({ checkin: latest, isGated, unlockTier });
});

// POST /api/dashboard/pulse/check-in — persist this month's energy / life-change answers.
dashboardRouter.post('/pulse/check-in', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  if (!(await hasFeature(plan, 'pulseInsights'))) {
    res.status(403).json({
      error: 'pulse_insights_not_available',
      message: 'Pulse Insights is not available on your current plan.',
    });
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
