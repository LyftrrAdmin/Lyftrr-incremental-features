import { Router } from 'express';
import { authRateLimitMiddleware } from '../../middleware/auth-rate-limit';
import { confirmLinkAccount, decodeLinkState } from '../../services/auth/link-account.service';
import { getDb, schema } from '../../db';
import { eq } from 'drizzle-orm';
import type { OAuthProvider, LinkAccountConfirmResponse } from '@lyftrr/types';

export const linkConfirmRouter = Router();

linkConfirmRouter.use(authRateLimitMiddleware);

// POST /api/auth/link-account/confirm
// Validates re-auth identity, links secondary provider, writes audit log
linkConfirmRouter.post('/', async (req, res): Promise<void> => {
  const { state } = req.body as { state?: string };

  if (!state) {
    res.status(400).json({ success: false, error: 'Missing state', code: 'STATE_MISMATCH' });
    return;
  }

  const decoded = decodeLinkState(state);
  if (!decoded) {
    res.status(400).json({ success: false, error: 'Invalid state format', code: 'STATE_MISMATCH' });
    return;
  }

  const clerkUserId = req.headers['x-clerk-user-id'] as string | undefined;
  if (!clerkUserId) {
    res.status(401).json({ success: false, error: 'Unauthorized', code: 'INTERNAL_ERROR' });
    return;
  }

  const db = getDb();

  // Look up the existing user by clerk ID
  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.clerk_id, clerkUserId))
    .limit(1);

  if (!user) {
    res.status(404).json({ success: false, error: 'User not found', code: 'INTERNAL_ERROR' });
    return;
  }

  const pendingProvider = (req.body.provider ?? 'google') as OAuthProvider;

  try {
    await confirmLinkAccount(db, user.id, pendingProvider, decoded.pendingProviderId);
  } catch (err) {
    const msg = (err as Error).message;
    if (msg === 'DUPLICATE_LINK') {
      res.status(409).json({ success: false, error: 'Provider already linked', code: 'DUPLICATE_LINK' });
      return;
    }
    res.status(500).json({ success: false, error: 'Internal error', code: 'INTERNAL_ERROR' });
    return;
  }

  const redirectTo = user.user_type === 'lifter' ? '/rise' : '/home';
  const response: LinkAccountConfirmResponse = {
    success:        true,
    linkedProvider: pendingProvider,
    redirectTo,
  };

  res.json(response);
});
