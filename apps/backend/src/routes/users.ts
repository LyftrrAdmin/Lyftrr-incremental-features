import { Router, type Request, type Response } from 'express';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../db';
import { verifiedClerkUserId } from '../lib/clerk-auth';

export const usersRouter = Router();

const ROLE_MAP = {
  RISER: 'riser',
  LIFTER: 'lifter',
  BOTH: 'both',
} as const;

type RoleInput = keyof typeof ROLE_MAP;

/**
 * Sets the caller's role. Identity comes solely from the verified Clerk JWT
 * (`Authorization: Bearer <token>`) — a `userId` in the URL is never trusted.
 *
 * Registered at both `/role` and `/:id/role`; the `:id` segment is retained for
 * backward compatibility with the existing frontend URL but is ignored.
 */
async function handleSetRole(req: Request, res: Response): Promise<void> {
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
}

// POST /api/users/role  (preferred)  and  /api/users/:id/role  (legacy, :id ignored)
usersRouter.post('/role', handleSetRole);
usersRouter.post('/:id/role', handleSetRole);
