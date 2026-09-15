import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAdminUser } from '../../lib/require-admin';
import {
  listPendingTaxonomyProposals,
  reviewSyntheticLevel,
  reviewTaxonomyProposal,
} from '../../services/taxonomy-editorial.service';

const reviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  notes: z.string().optional(),
});

const syntheticSkillSchema = z.object({
  // Same shape the synthesis schema enforces, so a reviewer cannot introduce a
  // key the resolver and the skills catalog would spell differently.
  skillKey: z
    .string()
    .min(2)
    .max(48)
    .regex(/^[a-z0-9_]+$/, 'skillKey must be lowercase snake_case'),
  importance: z.enum(['core', 'nice_to_have']).default('core'),
  // 0-3 to match the role_level_skills CHECK, so an accepted body can never
  // violate a database constraint.
  minProficiency: z.number().int().min(0).max(3),
  // Only used when the key is new to the catalog; derived from the key if absent.
  label: z.string().min(1).max(60).optional(),
});

// One of three decisions, each carrying only its own fields — `correct` cannot
// be sent without a replacement skill set, and `promote` cannot smuggle a new
// track id, which is the thing that must not move.
const syntheticReviewSchema = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('promote'),
    displayName: z.string().min(1).max(200).optional(),
  }),
  z.object({
    decision: z.literal('correct'),
    skills: z.array(syntheticSkillSchema).min(1).max(8),
  }),
  z.object({
    decision: z.literal('reject'),
    aliasLevelId: z.string().min(1).max(200).optional(),
  }),
]);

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
    const result = await reviewTaxonomyProposal(
      id,
      admin.userId,
      parsed.data.decision,
      parsed.data.notes,
    );
    if (!result) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    // `apply` is what tells a reviewer whether the taxonomy actually changed —
    // an approval that hit a colliding alias is still an approval, but nothing
    // moved, and that must be visible rather than inferred.
    res.json({ proposal: result.row, apply: result.apply });
  }),
);

adminTaxonomyRouter.post(
  '/synthetic/:levelId/review',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const levelId = String(req.params.levelId ?? '');
    if (!levelId) {
      res.status(400).json({ error: 'invalid_level_id' });
      return;
    }
    const parsed = syntheticReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_body' });
      return;
    }
    if (!admin.userId) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const result = await reviewSyntheticLevel(levelId, admin.userId, parsed.data);
    if (!result) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    // `changed` distinguishes "we did this" from "this was already done" — a
    // repeated decision is a no-op, not an error, and the reviewer should see
    // which of the two happened rather than infer it.
    res.json({ review: result });
  }),
);
