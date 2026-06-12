import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq, or } from 'drizzle-orm';
import { getDb } from '../../db';
import { users, profiles, verificationStatus, auditLogs } from '../../db/schema';
import { requireAdminUser } from '../../lib/require-admin';
import { VERIFICATION_DECISIONS } from '@lyftrr/constants';

export const adminLiftersRouter = Router();

const LIFTER_TYPES = or(eq(users.user_type, 'lifter'), eq(users.user_type, 'both'))!;

// GET /api/admin/lifters?status=pending|approved|rejected
// Admin-only. Lists Lifter applications for the manual review queue with the
// profile fields a reviewer needs. A Lifter with no verification_status row is
// treated as 'pending'. Default (no status filter) returns pending first.
adminLiftersRouter.get('/', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const statusParse = z.enum(['pending', 'approved', 'rejected']).optional().safeParse(req.query.status);
  if (!statusParse.success) {
    res.status(400).json({ error: 'invalid_status' });
    return;
  }
  const statusFilter = statusParse.data;

  try {
    const db = getDb();
    const rows = await db
      .select({
        id:               users.id,
        clerk_id:         users.clerk_id,
        name:             users.name,
        email:            users.email,
        avatar_url:       users.avatar_url,
        user_type:        users.user_type,
        created_at:       users.created_at,
        current_role:     profiles.current_role,
        current_company:  profiles.current_company,
        years_experience: profiles.years_experience,
        industry:         profiles.industry,
        bio:              profiles.bio,
        key_achievements: profiles.key_achievements,
        expertise_areas:  profiles.expertise_areas,
        status:           verificationStatus.status,
        score:            verificationStatus.score,
        reviewed_at:      verificationStatus.reviewed_at,
      })
      .from(users)
      .leftJoin(profiles, eq(profiles.user_id, users.id))
      .leftJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
      .where(LIFTER_TYPES)
      .orderBy(desc(users.created_at));

    const filtered = rows
      .map((r) => ({ ...r, status: r.status ?? 'pending' }))
      .filter((r) => !statusFilter || r.status === statusFilter);

    // LinkedIn "verified" is derived from Clerk (the source of truth for the
    // OIDC connection) rather than stored — avoids a stale flag and a schema
    // column. One lookup per listed application; the manual-review queue is
    // small, and a Clerk hiccup degrades to linkedin_verified:false, never a
    // failed list.
    const { createClerkClient } = await import('@clerk/backend');
    const clerk = createClerkClient({ secretKey: process.env['CLERK_SECRET_KEY'] });

    const applications = await Promise.all(
      filtered.map(async (r) => {
        let linkedin_verified = false;
        try {
          const cu = await clerk.users.getUser(r.clerk_id);
          linkedin_verified = cu.externalAccounts.some(
            (a) => a.provider.includes('linkedin') && a.verification?.status === 'verified',
          );
        } catch {
          // leave linkedin_verified = false
        }
        const { clerk_id: _clerk_id, ...rest } = r;
        return {
          ...rest,
          linkedin_verified,
          created_at:  r.created_at?.toISOString() ?? null,
          reviewed_at: r.reviewed_at?.toISOString() ?? null,
        };
      }),
    );

    res.json({ applications, count: applications.length });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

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
