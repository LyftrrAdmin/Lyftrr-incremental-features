import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../db';

export const usersRouter = Router();

const ROLE_MAP = {
  RISER: 'riser',
  LIFTER: 'lifter',
  BOTH: 'both',
} as const;

type RoleInput = keyof typeof ROLE_MAP;

// POST /api/users/:id/role
usersRouter.post('/:id/role', async (req, res): Promise<void> => {
  try {
    const userId = req.params['id'];

    if (!userId) {
      res.status(400).json({ success: false, error: 'user_id_required' });
      return;
    }

    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ success: false, error: 'unauthorized' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ success: false, error: 'unauthorized' });
      return;
    }

    const { verifyToken } = await import('@clerk/backend');
    let clerkUserId: string | undefined;
    try {
      const payload = await verifyToken(token, {
        secretKey: process.env['CLERK_SECRET_KEY'],
      });
      clerkUserId = payload?.sub;
    } catch {
      res.status(401).json({ success: false, error: 'unauthorized' });
      return;
    }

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
    const [targetUser] = await db
      .select({ id: schema.users.id, clerk_id: schema.users.clerk_id })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);

    if (!targetUser) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

    if (targetUser.clerk_id !== clerkUserId) {
      res.status(403).json({ success: false, error: 'forbidden' });
      return;
    }

    const updated = await db
      .update(schema.users)
      .set({
        user_type: role,
        updated_at: new Date(),
      })
      .where(eq(schema.users.id, userId))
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
