import { Router, Request, Response, NextFunction } from 'express';
import { desc, eq } from 'drizzle-orm';
import { getDb, schema } from '../db';
import { profiles, subscriptionRecords, users } from '../db/schema';
import { verifiedClerkUserId } from '../lib/clerk-auth';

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
