import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../db';
import { verifiedClerkUserId } from '../../lib/clerk-auth';
import type { AuthStatusResponse } from '@lyftrr/types';

export const statusRouter = Router();

// GET /api/auth/status — returns current auth state for the landing page
// Used to conditionally show "Sign In" vs "Go to App"
statusRouter.get('/', async (req, res): Promise<void> => {
  const clerkUserId = await verifiedClerkUserId(req);

  if (!clerkUserId) {
    const response: AuthStatusResponse = { authenticated: false };
    res.json(response);
    return;
  }

  const db = getDb();
  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.clerk_id, clerkUserId))
    .limit(1);

  if (!user) {
    const response: AuthStatusResponse = { authenticated: false };
    res.json(response);
    return;
  }

  // Onboarding is considered complete when the user has given consent (same gate as onboarding route)
  const consentRows = await db
    .select()
    .from(schema.consentRecords)
    .where(eq(schema.consentRecords.user_id, user.id))
    .limit(1);

  const response: AuthStatusResponse = {
    authenticated:      true,
    userType:           user.user_type as 'riser' | 'lifter' | 'both',
    onboardingComplete: consentRows.length > 0,
  };

  res.json(response);
});
