import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  authenticateTrajectoryRequest,
  requireLifterOrBoth,
} from '../middleware/trajectory-auth';
import { sendValidationError } from '../lib/api-errors';
import { businessLogger } from '../lib/business-log';
import {
  putAvailabilityRequestSchema,
  getAvailabilityQuerySchema,
  availabilityResponseSchema,
} from '../contracts/availability';
import { getAvailability, saveAvailability, AvailabilityConflictError } from '../services/availability.service';
import { getLifterPublicFeedback } from '../services/feedback.service';
import { lifterReviewsQuerySchema, lifterReviewsResponseSchema } from '../contracts/feedback';

export const liftersRouter = Router();

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

// GET /api/lifters/:id/availability — recurring windows + exceptions + computed
// open slots over a date range. Consumed by the Riser booking calendar (W24/M33)
// and by the Lifter's own availability editor. Any authenticated user may read.
liftersRouter.get('/:id/availability', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_lifter_id' });
    return;
  }

  const queryParse = getAvailabilityQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    sendValidationError(res, 'invalid_query', queryParse.error.flatten());
    return;
  }

  const result = await getAvailability(idParse.data, {
    from: queryParse.data.from,
    to: queryParse.data.to,
    excludeSessionId: queryParse.data.exclude_session_id,
  });
  if (!result) {
    res.status(404).json({ error: 'lifter_not_found' });
    return;
  }

  const validated = availabilityResponseSchema.safeParse(result);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }

  businessLogger(req)?.info({
    event: 'lifter.availability.fetched',
    userId: ctx.userId,
    lifterId: idParse.data,
    slots: validated.data.open_slots.length,
  });

  res.json(validated.data);
});

// GET /api/lifters/:id/reviews — public, riser-authored feedback about this
// Lifter (newest first, paginated). Lifter-authored feedback is never returned.
// Any authenticated user may read.
liftersRouter.get('/:id/reviews', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_lifter_id' });
    return;
  }

  const queryParse = lifterReviewsQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    sendValidationError(res, 'invalid_query', queryParse.error.flatten());
    return;
  }

  const result = await getLifterPublicFeedback(idParse.data, queryParse.data);

  businessLogger(req)?.info({
    event: 'lifter.reviews.fetched',
    userId: ctx.userId,
    lifterId: idParse.data,
    total: result.total,
  });

  res.status(200).json(lifterReviewsResponseSchema.parse(result));
});

// PUT /api/lifters/:id/availability — full declarative replace of the Lifter's
// recurring weekly windows + block-out dates. Owner-only.
liftersRouter.put('/:id/availability', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_lifter_id' });
    return;
  }

  // Only the Lifter themselves may edit their availability.
  if (ctx.userId !== idParse.data || !requireLifterOrBoth(ctx)) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }

  const bodyParse = putAvailabilityRequestSchema.safeParse(req.body ?? {});
  if (!bodyParse.success) {
    sendValidationError(res, 'invalid_body', bodyParse.error.flatten());
    return;
  }

  try {
    await saveAvailability(idParse.data, {
      windows: bodyParse.data.windows,
      exceptions: bodyParse.data.exceptions,
    });
  } catch (err) {
    if (err instanceof AvailabilityConflictError) {
      res.status(409).json({ error: 'availability_conflict', conflicts: err.conflicts });
      return;
    }
    throw err;
  }

  const result = await getAvailability(idParse.data);

  businessLogger(req)?.info({
    event: 'lifter.availability.saved',
    userId: ctx.userId,
    lifterId: idParse.data,
    windows: bodyParse.data.windows.length,
    exceptions: bodyParse.data.exceptions.length,
  });

  res.status(200).json(result);
});
