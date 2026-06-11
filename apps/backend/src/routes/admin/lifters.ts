import { Router } from 'express';
import { z } from 'zod';
import { and, eq, or } from 'drizzle-orm';
import { getDb } from '../../db';
import { users, verificationStatus, auditLogs } from '../../db/schema';
import { requireAdminUser } from '../../lib/require-admin';
import { VERIFICATION_DECISIONS } from '@lyftrr/constants';

export const adminLiftersRouter = Router();

const LIFTER_TYPES = or(eq(users.user_type, 'lifter'), eq(users.user_type, 'both'))!;

// `decision` is required; `score` (0–100) is an optional reviewer note.
const verifyBodySchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    score:    z.number().min(0).max(100).optional(),
  })
  .strict();

// POST /api/admin/lifters/:id/verify
// Admin-only. Records a verification decision for a Lifter: sets
// verification_status to 'approved'/'rejected', stamps reviewed_at, and writes
// the matching VERIFICATION_APPROVED/REJECTED audit log.
adminLiftersRouter.post('/:id/verify', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_lifter_id' });
    return;
  }
  const lifterId = idParse.data;

  const bodyParse = verifyBodySchema.safeParse(req.body ?? {});
  if (!bodyParse.success) {
    res.status(400).json({ error: 'validation_error', message: 'decision must be "approve" or "reject"; score must be 0–100' });
    return;
  }
  const { decision, score } = bodyParse.data;
  const { status, action } = VERIFICATION_DECISIONS[decision];

  try {
    const db = getDb();

    // One round-trip: confirm the target exists and is a Lifter (Risers have no
    // verification to decide) and read its current status. LEFT JOIN because a
    // Lifter may not have a verification_status row yet — a null status is
    // treated as 'pending'.
    const [lifter] = await db
      .select({ id: users.id, status: verificationStatus.status })
      .from(users)
      .leftJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
      .where(and(eq(users.id, lifterId), LIFTER_TYPES))
      .limit(1);

    if (!lifter) {
      res.status(404).json({ error: 'lifter_not_found' });
      return;
    }

    const previousStatus = lifter.status ?? 'pending';

    // A decision is only valid while the Lifter is still pending — a finalized
    // verification must not be re-decided or re-logged. The `setWhere` guard
    // makes this atomic: on an existing row the update fires only when the
    // status is still 'pending', so concurrent double-submits can't both win
    // (the loser's update matches nothing and `.returning()` is empty). A
    // missing row inserts straight to the decision — no row means pending.
    const reviewedAt = new Date();
    const [row] = await db
      .insert(verificationStatus)
      .values({
        user_id:     lifterId,
        status,
        score:       score ?? null,
        reviewed_at: reviewedAt,
      })
      .onConflictDoUpdate({
        target: verificationStatus.user_id,
        set: {
          status,
          score:       score ?? null,
          reviewed_at: reviewedAt,
        },
        setWhere: eq(verificationStatus.status, 'pending'),
      })
      .returning();

    if (!row) {
      res.status(409).json({ error: 'already_reviewed', status: previousStatus });
      return;
    }

    await db.insert(auditLogs).values({
      actor_user_id: admin.userId,
      action,
      entity_type:   'verification_status',
      entity_id:     lifterId,
      metadata:      { previous_status: previousStatus, new_status: status },
    });

    res.json({
      lifter_id:   lifterId,
      status:      row.status,
      score:       row.score,
      reviewed_at: row.reviewed_at?.toISOString() ?? null,
    });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});
