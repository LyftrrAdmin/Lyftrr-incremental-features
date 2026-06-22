import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '../../db';
import {
  users,
  profiles,
  verificationStatus,
  serviceOfferings,
  availabilityPreferences,
  auditLogs,
} from '../../db/schema';
import { requireAdminUser } from '../../lib/require-admin';
import { VERIFICATION_DECISIONS, VERIFICATION_REVISABLE_STATES } from '@lyftrr/constants';

export const adminLiftersRouter = Router();

const LIFTER_TYPES = or(eq(users.user_type, 'lifter'), eq(users.user_type, 'both'))!;

// GET /api/admin/lifters?status=pending|under_review|changes_requested|approved|rejected
// Admin-only. Lists Lifter applications for the manual review queue.
// A Lifter with no verification_status row is treated as 'pending'.
adminLiftersRouter.get('/', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const statusParse = z
    .enum(['pending', 'under_review', 'changes_requested', 'approved', 'rejected'])
    .optional()
    .safeParse(req.query.status);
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
        feedback:         verificationStatus.feedback,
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
    // small, and a Clerk hiccup degrades to linkedin_verified:false.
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

// GET /api/admin/lifters/:id
// Admin-only. Returns the full application detail for a single Lifter:
// profile, service offerings, availability, verification state, and the
// audit-log history for this application (most recent first).
adminLiftersRouter.get('/:id', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_lifter_id' });
    return;
  }
  const lifterId = idParse.data;

  try {
    const db = getDb();

    // Run all DB lookups in parallel — they are independent.
    const [profileRows, offeringRows, availabilityRows, historyRows] = await Promise.all([
      db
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
          linkedin_url:     profiles.linkedin_url,
          key_achievements: profiles.key_achievements,
          certifications:   profiles.certifications,
          expertise_areas:  profiles.expertise_areas,
          vs_status:        verificationStatus.status,
          vs_score:         verificationStatus.score,
          vs_feedback:      verificationStatus.feedback,
          vs_reviewed_by:   verificationStatus.reviewed_by,
          vs_reviewed_at:   verificationStatus.reviewed_at,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.user_id, users.id))
        .leftJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
        .where(and(eq(users.id, lifterId), LIFTER_TYPES))
        .limit(1),

      db
        .select({
          id:               serviceOfferings.id,
          title:            serviceOfferings.title,
          category:         serviceOfferings.category,
          duration_minutes: serviceOfferings.duration_minutes,
          price_inr:        serviceOfferings.price_inr,
          description:      serviceOfferings.description,
          delivery_format:  serviceOfferings.delivery_format,
          is_active:        serviceOfferings.is_active,
        })
        .from(serviceOfferings)
        .where(eq(serviceOfferings.lifter_id, lifterId))
        .orderBy(serviceOfferings.created_at),

      db
        .select({
          days_of_week:          availabilityPreferences.days_of_week,
          timezone:              availabilityPreferences.timezone,
          max_sessions_per_week: availabilityPreferences.max_sessions_per_week,
        })
        .from(availabilityPreferences)
        .where(eq(availabilityPreferences.user_id, lifterId))
        .limit(1),

      db
        .select({
          id:            auditLogs.id,
          action:        auditLogs.action,
          actor_user_id: auditLogs.actor_user_id,
          metadata:      auditLogs.metadata,
          created_at:    auditLogs.created_at,
        })
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.entity_type, 'verification_status'),
            eq(auditLogs.entity_id, lifterId),
          ),
        )
        .orderBy(desc(auditLogs.created_at))
        .limit(50),
    ]);

    const profile = profileRows[0];
    if (!profile) {
      res.status(404).json({ error: 'lifter_not_found' });
      return;
    }

    // LinkedIn check via Clerk
    let linkedin_verified = false;
    try {
      const { createClerkClient } = await import('@clerk/backend');
      const clerk = createClerkClient({ secretKey: process.env['CLERK_SECRET_KEY'] });
      const cu = await clerk.users.getUser(profile.clerk_id);
      linkedin_verified = cu.externalAccounts.some(
        (a) => a.provider.includes('linkedin') && a.verification?.status === 'verified',
      );
    } catch {
      // leave linkedin_verified = false
    }

    const { clerk_id: _clerk_id, vs_status, vs_score, vs_feedback, vs_reviewed_by, vs_reviewed_at, ...rest } = profile;

    res.json({
      ...rest,
      linkedin_verified,
      created_at: profile.created_at?.toISOString() ?? null,
      verification: {
        status:      vs_status ?? 'pending',
        score:       vs_score ?? null,
        feedback:    vs_feedback ?? null,
        reviewed_by: vs_reviewed_by ?? null,
        reviewed_at: vs_reviewed_at?.toISOString() ?? null,
      },
      service_offerings: offeringRows,
      availability: availabilityRows[0] ?? null,
      history: historyRows.map((h) => ({
        ...h,
        created_at: h.created_at.toISOString(),
      })),
    });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// Body schema for the verify endpoint.
// feedback is required when decision is 'request_changes' or 'reject'.
const verifyBodySchema = z
  .object({
    decision: z.enum(['start_review', 'approve', 'request_changes', 'reject']),
    score:    z.number().min(0).max(100).optional(),
    feedback: z.string().min(1).max(2000).optional(),
  })
  .strict()
  .refine(
    (d) => !['request_changes', 'reject'].includes(d.decision) || typeof d.feedback === 'string',
    {
      message: 'feedback is required for request_changes and reject decisions',
      path: ['feedback'],
    },
  );

// POST /api/admin/lifters/:id/verify
// Admin-only. Records a verification decision for a Lifter.
//
// Allowed decisions and their resulting states:
//   start_review    → under_review       (admin opens the application; reversible)
//   approve         → approved           (final; cannot be changed)
//   request_changes → changes_requested  (sends feedback back to Lifter; reversible)
//   reject          → rejected           (final; feedback required)
//
// Only transitions from a non-final state (pending | under_review |
// changes_requested) are accepted. Attempting to re-decide an already
// approved or rejected application returns 409.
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
    const firstIssue = bodyParse.error.issues[0];
    res.status(400).json({
      error:   'validation_error',
      message: firstIssue?.message ?? 'Invalid request body',
    });
    return;
  }
  const { decision, score, feedback } = bodyParse.data;
  const { status, action } = VERIFICATION_DECISIONS[decision];

  try {
    const db = getDb();

    // Confirm the target is a Lifter and read its current status.
    const [lifter] = await db
      .select({ id: users.id, currentStatus: verificationStatus.status })
      .from(users)
      .leftJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
      .where(and(eq(users.id, lifterId), LIFTER_TYPES))
      .limit(1);

    if (!lifter) {
      res.status(404).json({ error: 'lifter_not_found' });
      return;
    }

    const previousStatus = lifter.currentStatus ?? 'pending';

    // Guard: approved and rejected are final — no re-deciding.
    if (!VERIFICATION_REVISABLE_STATES.includes(previousStatus as typeof VERIFICATION_REVISABLE_STATES[number])) {
      res.status(409).json({ error: 'already_reviewed', status: previousStatus });
      return;
    }

    const reviewedAt = new Date();

    // INSERT ... ON CONFLICT DO UPDATE WHERE status IN (non-final states)
    // The setWhere makes this atomic: a concurrent double-submit can't win
    // twice because the second update will find the status already changed.
    const [row] = await db
      .insert(verificationStatus)
      .values({
        user_id:     lifterId,
        status,
        score:       score ?? null,
        feedback:    feedback ?? null,
        reviewed_by: admin.userId,
        reviewed_at: reviewedAt,
      })
      .onConflictDoUpdate({
        target: verificationStatus.user_id,
        set: {
          status,
          score:       score ?? null,
          feedback:    feedback ?? null,
          reviewed_by: admin.userId,
          reviewed_at: reviewedAt,
        },
        setWhere: inArray(verificationStatus.status, [...VERIFICATION_REVISABLE_STATES]),
      })
      .returning();

    if (!row) {
      // Race condition: status became final between the read and the write.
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
      feedback:    row.feedback,
      reviewed_by: row.reviewed_by,
      reviewed_at: row.reviewed_at?.toISOString() ?? null,
    });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});
