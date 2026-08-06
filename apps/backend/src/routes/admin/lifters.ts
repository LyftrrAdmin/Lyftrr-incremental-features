import { Router } from 'express';
import { z } from 'zod';
import { alias } from 'drizzle-orm/pg-core';
import { and, asc, count, desc, eq, ilike, inArray, or, SQL } from 'drizzle-orm';
import { getDb } from '../../db';
import {
  users,
  profiles,
  verificationStatus,
  serviceOfferings,
  availabilityWindows,
  userSettings,
  auditLogs,
} from '../../db/schema';
import { requireAdminUser } from '../../lib/require-admin';
import { VERIFICATION_ACTIVE_STATES } from '@lyftrr/constants';
import {
  recordVerificationDecision,
  LifterNotFoundError,
  VerificationAlreadyReviewedError,
  VerificationClaimedByAnotherReviewerError,
} from '../../services/verification.service';

export const adminLiftersRouter = Router();

const LIFTER_TYPES = or(eq(users.user_type, 'lifter'), eq(users.user_type, 'both'))!;

// Self-join to resolve the claiming/reviewing admin's identity for the UI
// (e.g. "currently under review by ops@lyftrr.ai") — verification_status only
// stores their user id.
const reviewers = alias(users, 'reviewers');

// A NULL verification_status.status means the Lifter selected the role (users.user_type
// set by POST /api/users/role) but never actually submitted the onboarding wizard —
// completeLifterOnboarding is the only place a verification_status row gets inserted.
// That's not a real application awaiting review, so it must never be treated as "pending"
// here — otherwise the admin queue shows applicants with no offerings/expertise data to
// review at all, and any decision on them 404s downstream (there's nothing to act on).
function buildStatusWhere(status?: string): SQL {
  if (!status) {
    return inArray(verificationStatus.status, [...VERIFICATION_ACTIVE_STATES]);
  }
  if (status === 'pending') {
    return eq(verificationStatus.status, 'pending');
  }
  return eq(
    verificationStatus.status,
    status as 'under_review' | 'changes_requested' | 'approved' | 'rejected',
  );
}

const listQuerySchema = z.object({
  status: z
    .enum(['pending', 'under_review', 'changes_requested', 'approved', 'rejected'])
    .optional(),
  role:   z.enum(['lifter', 'both']).optional(),
  search: z.string().max(200).optional(),
  page:   z.coerce.number().int().min(1).default(1),
  limit:  z.coerce.number().int().min(1).max(100).default(20),
});

// GET /api/admin/lifters — all Lifters, all statuses, paginated management list
adminLiftersRouter.get('/', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const queryParse = listQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
    return;
  }
  const { status, role, search, page, limit } = queryParse.data;
  const offset = (page - 1) * limit;

  try {
    const db = getDb();

    const roleWhere  = role ? eq(users.user_type, role) : LIFTER_TYPES;
    const statusWhere = status ? buildStatusWhere(status) : undefined;
    const searchWhere = search
      ? or(
          ilike(users.name, `%${search}%`),
          ilike(users.email, `%${search}%`),
          ilike(profiles.current_company, `%${search}%`),
        )
      : undefined;

    const finalWhere = and(roleWhere, statusWhere, searchWhere);

    const [countResult, rows] = await Promise.all([
      db
        .select({ total: count() })
        .from(users)
        .leftJoin(profiles, eq(profiles.user_id, users.id))
        .leftJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
        .where(finalWhere),

      db
        .select({
          id:               users.id,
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
          linkedin_url:     profiles.linkedin_url,
          certifications:   profiles.certifications,
          status:           verificationStatus.status,
          score:            verificationStatus.score,
          feedback:         verificationStatus.feedback,
          reviewed_by:      verificationStatus.reviewed_by,
          reviewed_by_email: reviewers.email,
          reviewed_at:      verificationStatus.reviewed_at,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.user_id, users.id))
        .leftJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
        .leftJoin(reviewers, eq(reviewers.id, verificationStatus.reviewed_by))
        .where(finalWhere)
        .orderBy(desc(users.created_at))
        .limit(limit)
        .offset(offset),
    ]);

    const total = countResult[0]?.total ?? 0;

    // Offerings a Lifter submitted during onboarding — admin reviews these right here
    // alongside the Lifter application itself, not on a separate screen.
    const lifterIds = rows.map((r) => r.id);
    const offeringRows = lifterIds.length
      ? await db
          .select({
            id:               serviceOfferings.id,
            lifter_id:        serviceOfferings.lifter_id,
            title:            serviceOfferings.title,
            category:         serviceOfferings.category,
            duration_minutes: serviceOfferings.duration_minutes,
            price_inr:        serviceOfferings.price_inr,
            description:      serviceOfferings.description,
            delivery_format:  serviceOfferings.delivery_format,
            approval_status:  serviceOfferings.approval_status,
            rejection_reason: serviceOfferings.rejection_reason,
          })
          .from(serviceOfferings)
          .where(inArray(serviceOfferings.lifter_id, lifterIds))
          .orderBy(serviceOfferings.created_at)
      : [];

    const offeringsByLifter = new Map<string, typeof offeringRows>();
    for (const o of offeringRows) {
      const list = offeringsByLifter.get(o.lifter_id) ?? [];
      list.push(o);
      offeringsByLifter.set(o.lifter_id, list);
    }

    // `linkedin_url` is only ever written by the LinkedIn OAuth connect callback
    // (see routes/auth/linkedin-connect.ts) — presence of a value is itself proof
    // the Lifter completed that OAuth exchange, so no separate Clerk lookup is needed.
    const lifters = rows.map((r) => ({
      ...r,
      linkedin_verified: Boolean(r.linkedin_url),
      status:            r.status ?? 'pending',
      created_at:        r.created_at?.toISOString() ?? null,
      reviewed_at:       r.reviewed_at?.toISOString() ?? null,
      service_offerings: offeringsByLifter.get(r.id) ?? [],
    }));

    res.json({
      lifters,
      count:      lifters.length,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

const verificationQueueQuerySchema = z.object({
  status: z.enum([...VERIFICATION_ACTIVE_STATES]).optional(),
  page:   z.coerce.number().int().min(1).default(1),
  limit:  z.coerce.number().int().min(1).max(100).default(20),
});

// GET /api/admin/lifters/verification-queue — active queue only (W40 screen)
// Registered before /:id so "verification-queue" is not matched as a UUID param.
adminLiftersRouter.get('/verification-queue', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const queryParse = verificationQueueQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
    return;
  }
  const { status, page, limit } = queryParse.data;
  const offset = (page - 1) * limit;

  const statusWhere = status
    ? eq(verificationStatus.status, status)
    : inArray(verificationStatus.status, [...VERIFICATION_ACTIVE_STATES]);

  const finalWhere = and(LIFTER_TYPES, statusWhere);

  try {
    const db = getDb();

    const [countResult, rows] = await Promise.all([
      db
        .select({ total: count() })
        .from(users)
        .leftJoin(profiles, eq(profiles.user_id, users.id))
        .innerJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
        .where(finalWhere),

      db
        .select({
          id:               users.id,
          name:             users.name,
          email:            users.email,
          avatar_url:       users.avatar_url,
          user_type:        users.user_type,
          created_at:       users.created_at,
          current_role:     profiles.current_role,
          current_company:  profiles.current_company,
          years_experience: profiles.years_experience,
          industry:         profiles.industry,
          expertise_areas:  profiles.expertise_areas,
          key_achievements: profiles.key_achievements,
          linkedin_url:     profiles.linkedin_url,
          status:           verificationStatus.status,
          score:            verificationStatus.score,
          feedback:         verificationStatus.feedback,
          reviewed_at:      verificationStatus.reviewed_at,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.user_id, users.id))
        .innerJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
        .where(finalWhere)
        .orderBy(asc(users.created_at))
        .limit(limit)
        .offset(offset),
    ]);

    const total = countResult[0]?.total ?? 0;

    // See the GET / handler above — linkedin_url presence implies OAuth-verified.
    const applications = rows.map((r) => ({
      ...r,
      status:            r.status ?? 'pending',
      linkedin_verified: Boolean(r.linkedin_url),
      created_at:        r.created_at?.toISOString() ?? null,
      reviewed_at:       r.reviewed_at?.toISOString() ?? null,
    }));

    res.json({
      applications,
      count:      applications.length,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// GET /api/admin/lifters/:id — full detail for the review panel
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

    const [profileRows, offeringRows, settingsRows, windowRows, historyRows] = await Promise.all([
      db
        .select({
          id:               users.id,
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
          vs_reviewed_by_email: reviewers.email,
          vs_reviewed_at:   verificationStatus.reviewed_at,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.user_id, users.id))
        .leftJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
        .leftJoin(reviewers, eq(reviewers.id, verificationStatus.reviewed_by))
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
          approval_status:  serviceOfferings.approval_status,
          rejection_reason: serviceOfferings.rejection_reason,
        })
        .from(serviceOfferings)
        .where(eq(serviceOfferings.lifter_id, lifterId))
        .orderBy(serviceOfferings.created_at),

      db
        .select({
          timezone:              userSettings.timezone,
          max_sessions_per_week: userSettings.max_sessions_per_week,
        })
        .from(userSettings)
        .where(eq(userSettings.user_id, lifterId))
        .limit(1),

      db
        .select({ day_of_week: availabilityWindows.day_of_week })
        .from(availabilityWindows)
        .where(eq(availabilityWindows.lifter_id, lifterId)),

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

    const { vs_status, vs_score, vs_feedback, vs_reviewed_by, vs_reviewed_by_email, vs_reviewed_at, ...rest } = profile;

    res.json({
      ...rest,
      linkedin_verified: Boolean(profile.linkedin_url),
      created_at: profile.created_at?.toISOString() ?? null,
      verification: {
        status:            vs_status ?? 'pending',
        score:             vs_score ?? null,
        feedback:          vs_feedback ?? null,
        reviewed_by:       vs_reviewed_by ?? null,
        reviewed_by_email: vs_reviewed_by_email ?? null,
        reviewed_at:       vs_reviewed_at?.toISOString() ?? null,
      },
      service_offerings: offeringRows,
      // Reconstruct the legacy {days_of_week, timezone, max_sessions_per_week}
      // shape: timezone/cap now live on user_settings; days derive from the
      // distinct weekdays the Lifter has recurring windows on.
      availability:      settingsRows[0]
        ? {
            days_of_week:          [...new Set(windowRows.map((w) => w.day_of_week))],
            timezone:              settingsRows[0].timezone,
            max_sessions_per_week: settingsRows[0].max_sessions_per_week,
          }
        : null,
      history: historyRows.map((h) => ({
        ...h,
        created_at: h.created_at.toISOString(),
      })),
    });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

const verifyBodySchema = z
  .object({
    decision: z.enum(['start_review', 'approve', 'request_changes', 'reject']),
    score:    z.number().min(0).max(100).optional(),
    feedback: z.string().min(1).max(2000).optional(),
  })
  .strict()
  .refine(
    (d) => !['request_changes', 'reject'].includes(d.decision) || typeof d.feedback === 'string',
    { message: 'feedback is required for request_changes and reject decisions', path: ['feedback'] },
  );

// POST /api/admin/lifters/:id/verify — record a verification decision
adminLiftersRouter.post('/:id/verify', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;
  // Claiming/deciding needs a real backing user id to attribute the audit log
  // entry and the claim-lock to — an admin recognized only via Clerk metadata
  // with no matching users row can't meaningfully claim or be compared against.
  if (!admin.userId) {
    res.status(403).json({ error: 'admin_user_not_found' });
    return;
  }
  const adminUserId = admin.userId;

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

  try {
    const result = await recordVerificationDecision({ adminUserId, lifterId, decision, score, feedback });

    res.json({
      lifter_id:   result.lifterId,
      status:      result.status,
      score:       result.score,
      feedback:    result.feedback,
      reviewed_by: result.reviewedBy,
      reviewed_at: result.reviewedAt?.toISOString() ?? null,
    });
  } catch (err) {
    if (err instanceof LifterNotFoundError) {
      res.status(404).json({ error: 'lifter_not_found' });
      return;
    }
    if (err instanceof VerificationAlreadyReviewedError) {
      res.status(409).json({ error: 'already_reviewed', status: err.status });
      return;
    }
    if (err instanceof VerificationClaimedByAnotherReviewerError) {
      res.status(409).json({ error: 'claimed_by_another_reviewer', status: err.status });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});
