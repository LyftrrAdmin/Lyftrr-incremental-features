import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES } from '@lyftrr/constants';
import { getDb, schema } from '../db';
import { profiles, subscriptionRecords, users } from '../db/schema';
import { isGcsConfigured, uploadPublicObject } from '../lib/gcs';
import {
  patchUserProfileRequestSchema,
  userProfileResponseSchema,
} from '../contracts/user-profile';
import { sendValidationError } from '../lib/api-errors';
import { businessLogger } from '../lib/business-log';
import { verifiedClerkUserId } from '../lib/clerk-auth';
import {
  authenticateTrajectoryRequest,
  requireRiserOrBoth,
} from '../middleware/trajectory-auth';
import { planSlugSchema, type PlanSlug } from '../contracts/trajectory';
import { roiResponseSchema } from '../contracts/roi';
import { getRoi } from '../services/roi.service';
import {
  patchUserSettingsRequestSchema,
  userSettingsResponseSchema,
} from '../contracts/user-settings';
import {
  getUserProfile,
  patchUserProfile,
  ProfileSkillValidationError,
  RoleFieldForbiddenError,
  UserProfileNotFoundError,
} from '../services/user-profile.service';
import {
  getUserSettings,
  patchUserSettings,
  UserSettingsNotFoundError,
} from '../services/user-settings.service';
import { ensureUserFromClerk, EmailAlreadyRegisteredError } from '../services/user-provisioning.service';
import {
  requireAdminUserReset,
  requireSelfUserReset,
} from '../lib/require-user-reset';
import { computeReputationScore } from '../services/reputation.service';
import { reliabilityRoleSchema, reputationScoreResponseSchema } from '../contracts/reputation';
import { getUserBadges } from '../services/badge.service';
import { ClerkAuthAdapter } from '@lyftrr/auth';
import {
  resetUserData,
  resolveUserByIdentifier,
  UserNotFoundForResetError,
} from '../services/user-reset.service';
import { signalSessionRefresh } from '../lib/session-refresh-signal';
import {
  deleteOwnAccount,
  AccountDeletionDisabledError,
  UserAlreadyDeletedError,
} from '../services/account-deletion.service';

const clerkAdapter = new ClerkAuthAdapter();

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

async function verifyClerkToken(authHeader: string | undefined): Promise<string | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  try {
    const { verifyToken } = await import('@clerk/backend');
    const payload = await verifyToken(token, { secretKey: process.env['CLERK_SECRET_KEY'] });
    return payload?.sub ?? null;
  } catch {
    return null;
  }
}

export const usersRouter = Router();

const ROLE_MAP = {
  RISER: 'riser',
  LIFTER: 'lifter',
  BOTH: 'both',
} as const;

type RoleInput = keyof typeof ROLE_MAP;

// GET /api/users/me
usersRouter.get('/me', asyncRoute(async (req, res) => {
  const clerkUserId = await verifyClerkToken(req.headers['authorization']);
  if (!clerkUserId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.clerk_id, clerkUserId)).limit(1);
  if (!user) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }

  const [profile] = await db.select().from(profiles).where(eq(profiles.user_id, user.id)).limit(1);

  const subs = await db
    .select()
    .from(subscriptionRecords)
    .where(eq(subscriptionRecords.user_id, user.id))
    .orderBy(desc(subscriptionRecords.created_at));

  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatar_url,
      userType: user.user_type,
      plan: user.plan,
    },
    profile: profile ? {
      bio: profile.bio,
      currentRole: profile.current_role,
      currentCompany: profile.current_company,
      yearsExperience: profile.years_experience,
      skills: profile.skills ?? [],
      targetRole: profile.target_role,
      industry: profile.industry,
      careerAmbition: profile.career_ambition,
      linkedinUrl: profile.linkedin_url,
      phone: profile.phone,
      dateOfBirth: profile.date_of_birth,
      gender: profile.gender,
      movementType: profile.movement_type,
      salaryDipComfort: profile.salary_dip_comfort,
    } : null,
    subscriptions: subs.map((s) => ({
      id: s.id,
      planSlug: s.plan_slug,
      status: s.status,
      currentPeriodStart: s.current_period_start,
      currentPeriodEnd: s.current_period_end,
      guaranteeStartAt: s.guarantee_start_at,
      cancelledAt: s.cancelled_at,
      createdAt: s.created_at,
    })),
  });
}));

// DELETE /api/users/me/reset — wipe all user-linked data; identity row kept (QA/dev).
usersRouter.delete('/me/reset', asyncRoute(async (req, res) => {
  const caller = await authenticateTrajectoryRequest(req);
  if (!caller) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const auth = await requireSelfUserReset(req, res, caller.userId);
  if (!auth) return;

  try {
    const result = await resetUserData(getDb(), auth.userId, {
      actorUserId: auth.userId,
    });
    // This clears the caller's own onboardingComplete/userType Clerk metadata (see
    // resetUserData -> clearClerkOnboardingFlag) — self-triggered, so the signal applies.
    signalSessionRefresh(res);
    res.json(result);
  } catch (err) {
    if (err instanceof UserNotFoundForResetError) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    throw err;
  }
}));

// DELETE /api/users/:userId/reset — internal UUID or Clerk id; admin only.
// NOTE: this resets a DIFFERENT user's (target.id) Clerk metadata than the caller
// (auth.userId, the admin) — signaling this response would only reach the admin's own
// browser, whose metadata never changed. The affected user's browser, if they have one
// open, has no way to find out via this mechanism at all — the signal only fires on
// responses to requests THEY make, and this isn't one. Their session stays stale until
// they sign out/in or manually refresh. Fixing that for real would need server-push
// infra (WebSocket/SSE) broadcasting to that specific user's open connections, which
// doesn't exist today — acceptable for now since this is a QA/dev reset tool, not a
// live-user-facing flow.
usersRouter.delete('/:userId/reset', asyncRoute(async (req, res) => {
  const userIdParam = req.params['userId'];
  if (typeof userIdParam !== 'string' || !userIdParam) {
    res.status(400).json({ error: 'invalid_user_id' });
    return;
  }

  const db = getDb();
  const target = await resolveUserByIdentifier(db, userIdParam);
  if (!target) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }

  const auth = await requireAdminUserReset(req, res);
  if (!auth) return;

  try {
    const result = await resetUserData(db, target.id, {
      actorUserId: auth.userId,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof UserNotFoundForResetError) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    throw err;
  }
}));

const deleteAccountBodySchema = z.object({
  reason: z.string().trim().min(1).max(2000).optional(),
}).strict();

// POST /api/users/me/delete-account — self-serve account deletion (soft
// delete: account_status='deleted'). Distinct from DELETE /me/reset above
// (that wipes data, keeps the identity row for QA re-use; this ends the
// account itself). See account-deletion.service.ts for why this is never a
// physical row delete.
usersRouter.post('/me/delete-account', asyncRoute(async (req, res) => {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const parsed = deleteAccountBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    await deleteOwnAccount(ctx.userId, ctx.clerkId, parsed.data.reason);
    res.status(200).json({ success: true });
  } catch (err) {
    if (err instanceof AccountDeletionDisabledError) {
      res.status(403).json({ error: 'delete_account_disabled' });
      return;
    }
    if (err instanceof UserAlreadyDeletedError) {
      res.status(409).json({ error: 'already_deleted' });
      return;
    }
    throw err;
  }
}));

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

// ── Avatar upload ───────────────────────────────────────────────────────────
const AVATAR_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES, files: 1 },
});

// POST /api/users/me/avatar — multipart field "avatar". Uploads to the public
// GCS bucket and stores the resulting URL on the caller's user row.
usersRouter.post('/me/avatar', (req, res) => {
  avatarUpload.single('avatar')(req, res, (uploadErr) => {
    void (async () => {
      if (uploadErr) {
        const code = uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
          ? 'file_too_large'
          : 'upload_failed';
        res.status(400).json({ error: code });
        return;
      }

      const ctx = await authOr401(req, res);
      if (!ctx) return;

      if (!isGcsConfigured()) {
        res.status(503).json({ error: 'storage_not_configured' });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'no_file' });
        return;
      }

      const ext = AVATAR_MIME_EXT[file.mimetype];
      if (!ext) {
        res.status(400).json({ error: 'unsupported_type', message: 'Only JPEG, PNG, or WebP images are allowed' });
        return;
      }

      try {
        // Stable key per user — overwrites the previous avatar, so no orphans
        // accumulate. A version query param busts the CDN/browser cache.
        const key = `avatars/${ctx.userId}.${ext}`;
        const baseUrl = await uploadPublicObject({
          key,
          buffer: file.buffer,
          contentType: file.mimetype,
        });
        const avatarUrl = `${baseUrl}?v=${Date.now()}`;

        await getDb()
          .update(users)
          .set({ avatar_url: avatarUrl, updated_at: new Date() })
          .where(eq(users.id, ctx.userId));

        businessLogger(req)?.info({ event: 'user.avatar.updated' });
        res.json({ avatarUrl });
      } catch (err) {
        console.error('[users] avatar upload failed', err);
        res.status(502).json({ error: 'upload_failed' });
      }
    })().catch(() => {
      if (!res.headersSent) res.status(500).json({ error: 'internal_error' });
    });
  });
});

// ── Self-scoped profile / settings / roi ───────────────────────────────────
// The caller is resolved from the verified Clerk token (ctx.userId), so these
// take no id in the path — the client never needs the internal user id.

// GET /api/users/me/profile
usersRouter.get('/me/profile', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const profile = await getUserProfile(ctx.userId);
  if (!profile) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }

  const validated = userProfileResponseSchema.safeParse(profile);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }

  res.json(validated.data);
}));

// PATCH /api/users/me/profile
usersRouter.patch('/me/profile', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const parsed = patchUserProfileRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const updated = await patchUserProfile(ctx.userId, parsed.data);
    const validated = userProfileResponseSchema.safeParse(updated);
    if (!validated.success) {
      res.status(500).json({ error: 'invalid_response' });
      return;
    }
    res.json(validated.data);
  } catch (err) {
    if (err instanceof UserProfileNotFoundError) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    if (err instanceof ProfileSkillValidationError) {
      sendValidationError(res, err.code, err.invalidKeys, 422);
      return;
    }
    if (err instanceof RoleFieldForbiddenError) {
      res.status(403).json({ error: 'forbidden_fields', fields: err.fields });
      return;
    }
    throw err;
  }
}));

// GET /api/users/me/settings
usersRouter.get('/me/settings', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const settings = await getUserSettings(ctx.userId);
  if (!settings) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }

  const validated = userSettingsResponseSchema.safeParse(settings);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }

  res.json(validated.data);
}));

// PATCH /api/users/me/settings
usersRouter.patch('/me/settings', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const parsed = patchUserSettingsRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const updated = await patchUserSettings(ctx.userId, parsed.data);
    const validated = userSettingsResponseSchema.safeParse(updated);
    if (!validated.success) {
      res.status(500).json({ error: 'invalid_response' });
      return;
    }
    res.json(validated.data);
  } catch (err) {
    if (err instanceof UserSettingsNotFoundError) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    throw err;
  }
}));

// GET /api/users/me/roi — ROI Tracker (P2-BE-07). Riser-only.
// Total career value for all tiers; breakdown/history/comparison gated for
// discover. Formula lives in roi-formula.ts (pending Santosh sign-off).
usersRouter.get('/me/roi', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';

  const roi = await getRoi(ctx.userId, plan);
  if (!roi) {
    res.status(404).json({ error: 'no_trajectory' });
    return;
  }

  const validated = roiResponseSchema.safeParse(roi);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }

  businessLogger(req)?.info({
    event: 'roi.fetched',
    userId: ctx.userId,
    plan: ctx.plan,
  });
  res.json(validated.data);
}));

// GET /api/users/:id/reputation?role=riser|lifter — any signed-in user may view
// (matches the existing openness of profile/review browsing). The Lifter-role
// score is also folded into GET /api/lifters/:id (connect-lifters.service.ts) —
// this general endpoint exists for the Riser-role direction and any other
// future consumer (e.g. a Lifter deciding whether to accept a booking request).
usersRouter.get('/:id/reputation', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const roleParse = reliabilityRoleSchema.safeParse(req.query['role']);
  if (!roleParse.success) {
    sendValidationError(res, 'invalid_role', roleParse.error.flatten());
    return;
  }

  const userId = req.params['id'] as string;
  const result = await computeReputationScore(userId, roleParse.data);
  res.status(200).json(reputationScoreResponseSchema.parse(result));
}));

// GET /api/users/me/badges — convenience self-view, same shape as /:id/badges
// below (registered first so it isn't shadowed by the :id param route).
usersRouter.get('/me/badges', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  const result = await getUserBadges(ctx.userId);
  res.status(200).json(result);
}));

// GET /api/users/:id/badges — public: any authenticated user may view any
// profile's earned badges (no private badges in P2, per the sprint-5 AC).
usersRouter.get('/:id/badges', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const userId = req.params['id'] as string;
  const db = getDb();
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }

  const result = await getUserBadges(userId);
  res.status(200).json(result);
}));

// Merges a requested role onto the user's current one — additive only, never
// drops an existing role (a Riser adding Lifter becomes 'both', not 'lifter').
function mergeRole(current: 'riser' | 'lifter' | 'both', requested: 'riser' | 'lifter' | 'both'): 'riser' | 'lifter' | 'both' {
  if (requested === 'both' || current === 'both' || current === requested) {
    return requested === 'both' ? 'both' : current;
  }
  return 'both';
}

// POST /api/users/:id/role — add a role to the caller's existing account
// (Dual Role: "add second role", not "replace my role"). Onboarding's initial
// role selection uses POST /api/users/role instead, where overwrite semantics
// are correct (a brand-new user has no prior role to preserve).
usersRouter.post('/:id/role', async (req, res): Promise<void> => {
  try {
    const clerkUserId = await verifiedClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ success: false, error: 'unauthorized' });
      return;
    }

    if (req.params['id'] !== clerkUserId) {
      res.status(403).json({ success: false, error: 'forbidden' });
      return;
    }

    const rawRole = req.body?.role;
    if (typeof rawRole !== 'string' || !(rawRole in ROLE_MAP)) {
      res.status(400).json({ success: false, error: 'invalid_role' });
      return;
    }

    const requestedRole = ROLE_MAP[rawRole as RoleInput];

    const db = getDb();
    const [existing] = await db
      .select({ id: schema.users.id, user_type: schema.users.user_type })
      .from(schema.users)
      .where(eq(schema.users.clerk_id, clerkUserId))
      .limit(1);

    if (!existing) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

    const newRole = mergeRole(existing.user_type, requestedRole);

    if (newRole === existing.user_type) {
      res.status(200).json({
        success: true,
        userId: existing.id,
        userType: existing.user_type,
      });
      return;
    }

    const updated = await db
      .update(schema.users)
      .set({
        user_type: newRole,
        updated_at: new Date(),
      })
      .where(eq(schema.users.id, existing.id))
      .returning({
        id: schema.users.id,
        user_type: schema.users.user_type,
      });

    // Push the merged role to Clerk immediately — otherwise userType-gated
    // client UI (the Riser/Lifter dashboard toggle, proxy.ts's route guards)
    // stays wrong for the entire duration of the new role's onboarding, which
    // is still pending at this point. onboarding_phase is what actually lets
    // proxy.ts allow the caller back into that role's /onboarding/** subtree —
    // see proxy.ts's isOnboardingRoute handling — and gets cleared once that
    // onboarding completes (setOnboardingComplete does this unconditionally).
    try {
      await clerkAdapter.setUserType(clerkUserId, newRole);
      if (requestedRole === 'lifter' || requestedRole === 'riser') {
        await clerkAdapter.setOnboardingPhase(
          clerkUserId,
          requestedRole === 'lifter' ? 'adding_lifter_role' : 'adding_riser_role',
        );
      }
      signalSessionRefresh(res);
    } catch (err) {
      console.warn('[users] failed to sync merged role to Clerk metadata', err);
    }

    res.status(200).json({
      success: true,
      userId: updated[0].id,
      userType: updated[0].user_type,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

usersRouter.post('/role', async (req: Request, res: Response): Promise<void> => {
  try {
    const clerkUserId = await verifiedClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ success: false, error: 'unauthorized' });
      return;
    }

    const rawRole = req.body?.role;
    if (typeof rawRole !== 'string' || !(rawRole in ROLE_MAP)) {
      res.status(400).json({ success: false, error: 'invalid_role' });
      return;
    }

    const role = ROLE_MAP[rawRole as RoleInput];

    const db = getDb();
    const setRole = () =>
      db
        .update(schema.users)
        .set({
          user_type: role,
          updated_at: new Date(),
        })
        .where(eq(schema.users.clerk_id, clerkUserId))
        .returning({
          id: schema.users.id,
          user_type: schema.users.user_type,
        });

    let updated = await setRole();

    if (updated.length === 0) {
      // This is the caller's first authenticated write, made moments after email
      // verification — the async Clerk webhook that provisions the `users` row can
      // still be in flight, so a 404 here doesn't mean the account doesn't exist.
      const ensured = await ensureUserFromClerk(clerkUserId);
      if (!ensured) {
        res.status(404).json({ success: false, error: 'user_not_found' });
        return;
      }
      updated = await setRole();
    }

    if (updated.length === 0) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

    res.status(200).json({
      success: true,
      userId: updated[0].id,
      userType: updated[0].user_type,
    });
  } catch (err) {
    if (err instanceof EmailAlreadyRegisteredError) {
      // A previous account with this email was deleted in Clerk but its
      // local users row wasn't cleaned up — not the caller's fault and not
      // "account doesn't exist", so don't report it as user_not_found.
      res.status(409).json({ success: false, error: 'email_already_registered' });
      return;
    }
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});
