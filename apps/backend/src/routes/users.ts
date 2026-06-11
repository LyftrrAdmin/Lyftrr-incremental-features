import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { getDb, schema } from '../db';
import { profiles, subscriptionRecords, users } from '../db/schema';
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
import {
  requireAdminUserReset,
  requireSelfUserReset,
} from '../lib/require-user-reset';
import {
  resetUserData,
  resolveUserByIdentifier,
  UserNotFoundForResetError,
} from '../services/user-reset.service';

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

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

function parseUserIdParam(req: Request, res: Response): string | null {
  const parsed = z.string().uuid().safeParse(req.params.id);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_user_id' });
    return null;
  }
  return parsed.data;
}

// GET /api/users/:id/profile
usersRouter.get('/:id/profile', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const userId = parseUserIdParam(req, res);
  if (!userId) return;

  if (ctx.userId !== userId) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }

  const profile = await getUserProfile(userId);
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

// PATCH /api/users/:id/profile
usersRouter.patch('/:id/profile', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const userId = parseUserIdParam(req, res);
  if (!userId) return;

  if (ctx.userId !== userId) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }

  const parsed = patchUserProfileRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const updated = await patchUserProfile(userId, parsed.data);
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

// GET /api/users/:id/settings
usersRouter.get('/:id/settings', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const userId = parseUserIdParam(req, res);
  if (!userId) return;

  if (ctx.userId !== userId) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }

  const settings = await getUserSettings(userId);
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

// PATCH /api/users/:id/settings
usersRouter.patch('/:id/settings', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const userId = parseUserIdParam(req, res);
  if (!userId) return;

  if (ctx.userId !== userId) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }

  const parsed = patchUserSettingsRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    const updated = await patchUserSettings(userId, parsed.data);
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

// GET /api/users/:id/roi — ROI Tracker (P2-BE-07). Riser-only, self-only.
// Total career value for all tiers; breakdown/history/comparison gated for
// discover. Formula lives in roi-formula.ts (pending Santosh sign-off).
usersRouter.get('/:id/roi', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const userId = parseUserIdParam(req, res);
  if (!userId) return;

  if (ctx.userId !== userId) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }

  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }

  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';

  const roi = await getRoi(userId, plan);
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

// POST /api/users/:id/role
usersRouter.post('/:id/role', async (req, res): Promise<void> => {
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
    const updated = await db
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
    const updated = await db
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
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});
