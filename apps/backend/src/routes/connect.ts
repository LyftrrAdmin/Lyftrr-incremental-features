import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  authenticateTrajectoryRequest,
  requireRiserOrBoth,
} from '../middleware/trajectory-auth';
import { sendValidationError } from '../lib/api-errors';
import { businessLogger } from '../lib/business-log';
import {
  lifterProfileSchema,
  liftersQuerySchema,
  liftersResponseSchema,
} from '../contracts/connect';
import { getLifters, getLifterProfile } from '../services/connect-lifters.service';
import { hasFeature } from '../lib/plan-features';
import { planSlugSchema } from '../contracts/trajectory';

export const connectRouter = Router();

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

// GET /api/connect/lifters — paginated Lifter cards for the Connect Experts tab.
connectRouter.get('/lifters', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }
  // Lifter browsing is gated by the same 'lifterBooking' feature flag as
  // actually booking one — see dashboard.ts's gateLifterRecs comment for why
  // these share one gate instead of a separate 'browsing' flag. Discover
  // shows the compare-plans upsell instead (see settings/subscription's
  // FEATURES_BY_TIER "No Lifter Browsing").
  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan = planParse.success ? planParse.data : 'discover';
  if (!(await hasFeature(plan, 'lifterBooking'))) {
    res.status(403).json({ error: 'plan_upgrade_required' });
    return;
  }

  const parsed = liftersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_query', parsed.error.flatten());
    return;
  }

  const body = await getLifters(ctx, parsed.data);
  const validated = liftersResponseSchema.safeParse(body);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }

  businessLogger(req)?.info({
    event: 'connect.lifters.fetched',
    userId: ctx.userId,
    page: parsed.data.page,
    limit: parsed.data.limit,
    total: validated.data.total,
    filters: {
      industry:   parsed.data.industry,
      experience: parsed.data.experience,
      category:   parsed.data.category,
      price_min:  parsed.data.price_min,
      price_max:  parsed.data.price_max,
      q:          parsed.data.q,
    },
  });
  res.json(validated.data);
});

// GET /api/connect/lifters/:id — full profile for a single Lifter.
connectRouter.get('/lifters/:id', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_lifter_id' });
    return;
  }

  const profile = await getLifterProfile(ctx, idParse.data);
  if (!profile) {
    res.status(404).json({ error: 'lifter_not_found' });
    return;
  }

  const validated = lifterProfileSchema.safeParse(profile);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }

  businessLogger(req)?.info({
    event: 'connect.lifter.profile.fetched',
    userId: ctx.userId,
    lifterId: idParse.data,
  });

  res.json(validated.data);
});
