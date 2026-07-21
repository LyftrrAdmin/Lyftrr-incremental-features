import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAdminUser } from '../../lib/require-admin';
import { sendValidationError } from '../../lib/api-errors';
import { adminReferralListResponseSchema } from '../../contracts/referrals';
import { listAllReferrals } from '../../services/referral.service';

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminReferralsRouter = Router();

// GET /api/admin/referrals — read-only oversight list, real DB-side pagination.
adminReferralsRouter.get('/', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const queryParse = listQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    sendValidationError(res, 'invalid_query', queryParse.error.flatten());
    return;
  }
  const { page, limit } = queryParse.data;

  const { referrals, total } = await listAllReferrals({ page, limit });
  const body = { referrals, total, page, limit, total_pages: Math.ceil(total / limit) };
  const validated = adminReferralListResponseSchema.safeParse(body);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }
  res.json(validated.data);
}));
