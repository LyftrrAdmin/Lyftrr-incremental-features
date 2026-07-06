import { Router } from 'express';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '../../db';
import { serviceOfferings, auditLogs } from '../../db/schema';
import { requireAdminUser } from '../../lib/require-admin';

export const adminOfferingsRouter = Router();

// Offerings are listed inline on each Lifter's card in /admin/verification (via
// GET /api/admin/lifters' nested service_offerings), not on a separate screen — this
// router only needs the review action itself.
const reviewBodySchema = z
  .object({
    decision:         z.enum(['approve', 'reject']),
    rejection_reason: z.string().min(1).max(500).optional(),
  })
  .strict();

// PATCH /api/admin/offerings/:id/review — approve or reject a single offering. Not locked to
// a one-shot decision (unlike Lifter verification) — a Lifter can edit pricing/details later,
// which resets approval_status to 'pending' on re-submit, so admins may need to revisit.
adminOfferingsRouter.patch('/:id/review', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_offering_id' });
    return;
  }
  const offeringId = idParse.data;

  const bodyParse = reviewBodySchema.safeParse(req.body ?? {});
  if (!bodyParse.success) {
    const firstIssue = bodyParse.error.issues[0];
    res.status(400).json({ error: 'validation_error', message: firstIssue?.message ?? 'Invalid request body' });
    return;
  }
  const { decision, rejection_reason } = bodyParse.data;
  const newStatus = decision === 'approve' ? 'approved' : 'rejected';

  try {
    const db = getDb();

    const [existing] = await db
      .select({ lifter_id: serviceOfferings.lifter_id, approval_status: serviceOfferings.approval_status })
      .from(serviceOfferings)
      .where(eq(serviceOfferings.id, offeringId))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'offering_not_found' });
      return;
    }

    const reviewedAt = new Date();
    const [row] = await db
      .update(serviceOfferings)
      .set({
        approval_status:  newStatus,
        reviewed_by:       admin.userId,
        reviewed_at:       reviewedAt,
        rejection_reason:  newStatus === 'rejected' ? rejection_reason ?? null : null,
        updated_at:        reviewedAt,
      })
      .where(eq(serviceOfferings.id, offeringId))
      .returning();

    await db.insert(auditLogs).values({
      actor_user_id: admin.userId,
      action:        'ADMIN_ACTION',
      entity_type:   'service_offering',
      entity_id:     offeringId,
      metadata: {
        type:             decision === 'approve' ? 'offering_approved' : 'offering_rejected',
        lifter_id:        existing.lifter_id,
        previous_status:  existing.approval_status,
        new_status:       newStatus,
        rejection_reason: rejection_reason ?? null,
      },
    });

    res.json({
      id:               row?.id,
      approval_status:  row?.approval_status,
      reviewed_by:       row?.reviewed_by,
      reviewed_at:       row?.reviewed_at?.toISOString() ?? null,
      rejection_reason: row?.rejection_reason ?? null,
    });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});
