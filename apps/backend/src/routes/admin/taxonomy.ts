import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { verifiedClerkUserId } from '../../lib/clerk-auth';
import {
  listPendingTaxonomyProposals,
  reviewTaxonomyProposal,
} from '../../services/taxonomy-editorial.service';

const reviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  notes: z.string().optional(),
});

export const adminTaxonomyRouter = Router();

adminTaxonomyRouter.get(
  '/editorial-queue',
  async (req: Request, res: Response) => {
    const clerkId = await verifiedClerkUserId(req);
    if (!clerkId) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const rows = await listPendingTaxonomyProposals();
    res.json({ proposals: rows });
  },
);

adminTaxonomyRouter.post(
  '/editorial-queue/:id/review',
  async (req: Request, res: Response) => {
    const clerkId = await verifiedClerkUserId(req);
    if (!clerkId) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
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
    const row = await reviewTaxonomyProposal(
      id,
      clerkId,
      parsed.data.decision,
      parsed.data.notes,
    );
    if (!row) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    res.json({ proposal: row });
  },
);
