import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../db';
import { verifiedClerkUserId } from '../../lib/clerk-auth';
import { REDIRECT_PATHS } from '@lyftrr/constants';

export const signOutRouter = Router();

// POST /api/auth/sign-out
// Writes sign_out audit log and redirects to landing page
signOutRouter.post('/', async (req, res): Promise<void> => {
  const clerkUserId = await verifiedClerkUserId(req);

  if (clerkUserId) {
    const db = getDb();
    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.clerk_id, clerkUserId))
      .limit(1);

    if (user) {
      await db.insert(schema.auditLogs).values({
        actor_user_id: user.id,
        action:        'SIGN_OUT',
        entity_type:   'user',
        entity_id:     user.id,
        metadata:      {},
      });
    }
  }

  res.redirect(302, REDIRECT_PATHS.SIGN_OUT);
});
