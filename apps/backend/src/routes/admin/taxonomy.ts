import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAdminUser } from '../../lib/require-admin';
import {
  listPendingTaxonomyProposals,
  reviewTaxonomyProposal,
} from '../../services/taxonomy-editorial.service';

const reviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  notes: z.string().optional(),
});

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export const adminTaxonomyRouter = Router();

adminTaxonomyRouter.get(
  '/editorial-queue',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const rows = await listPendingTaxonomyProposals();
    res.json({ proposals: rows });
  }),
);

adminTaxonomyRouter.post(
  '/editorial-queue/:id/review',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'invalid_id' });
      return;
    }
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_body' });
      return;
    }
    if (!admin.userId) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const row = await reviewTaxonomyProposal(
      id,
      admin.userId,
      parsed.data.decision,
      parsed.data.notes,
    );
    if (!row) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    res.json({ proposal: row });
  }),
);
