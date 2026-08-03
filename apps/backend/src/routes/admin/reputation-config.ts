import { Router, Request, Response, NextFunction } from 'express';
import { requireAdminUser } from '../../lib/require-admin';
import { sendValidationError } from '../../lib/api-errors';
import { reputationConfigRequestSchema, reputationConfigResponseSchema } from '../../contracts/reputation';
import { getReputationConfig, updateReputationConfig } from '../../services/reputation.service';

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

function toResponse(row: Awaited<ReturnType<typeof getReputationConfig>>) {
  return { ...row, updated_at: row.updated_at.toISOString() };
}

export const adminReputationConfigRouter = Router();

// GET /api/admin/reputation-config
adminReputationConfigRouter.get('/', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const config = await getReputationConfig();
  res.json(reputationConfigResponseSchema.parse(toResponse(config)));
}));

// PATCH /api/admin/reputation-config — full-replace, mirrors referral-reward-tiers'
// pattern (a small admin-tuned config, not worth partial-field cross-validation).
adminReputationConfigRouter.patch('/', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const parsed = reputationConfigRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  const config = await updateReputationConfig(parsed.data);
  res.json(reputationConfigResponseSchema.parse(toResponse(config)));
}));
