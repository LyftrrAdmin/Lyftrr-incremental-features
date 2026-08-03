import { Router, Request, Response, NextFunction } from 'express';
import { requireAdminUser } from '../../lib/require-admin';
import { sendValidationError } from '../../lib/api-errors';
import {
  referralRewardTierRequestSchema,
  referralRewardTierResponseSchema,
  referralRewardTierListResponseSchema,
} from '../../contracts/referrals';
import {
  listReferralRewardTiers,
  createReferralRewardTier,
  updateReferralRewardTier,
  ReferralRewardTierError,
} from '../../services/referral.service';

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

const TIER_ERROR_STATUS: Record<string, number> = {
  tier_not_found: 404,
  conversions_required_already_exists: 409,
};

export const adminReferralRewardTiersRouter = Router();

// GET /api/admin/referral-reward-tiers
adminReferralRewardTiersRouter.get('/', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const tiers = await listReferralRewardTiers();
  const validated = referralRewardTierListResponseSchema.safeParse({ tiers });
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }
  res.json(validated.data);
}));

// POST /api/admin/referral-reward-tiers
adminReferralRewardTiersRouter.post('/', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const parsed = referralRewardTierRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const tier = await createReferralRewardTier(parsed.data);
    const validated = referralRewardTierResponseSchema.safeParse(tier);
    if (!validated.success) {
      res.status(500).json({ error: 'invalid_response' });
      return;
    }
    res.status(201).json(validated.data);
  } catch (err) {
    if (err instanceof ReferralRewardTierError) {
      res.status(TIER_ERROR_STATUS[err.code] ?? 500).json({ error: err.code });
      return;
    }
    throw err;
  }
}));

// PATCH /api/admin/referral-reward-tiers/:id — full-replace (see contract comment).
adminReferralRewardTiersRouter.patch('/:id', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const parsed = referralRewardTierRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const tier = await updateReferralRewardTier(req.params['id'] as string, parsed.data);
    const validated = referralRewardTierResponseSchema.safeParse(tier);
    if (!validated.success) {
      res.status(500).json({ error: 'invalid_response' });
      return;
    }
    res.json(validated.data);
  } catch (err) {
    if (err instanceof ReferralRewardTierError) {
      res.status(TIER_ERROR_STATUS[err.code] ?? 500).json({ error: err.code });
      return;
    }
    throw err;
  }
}));
