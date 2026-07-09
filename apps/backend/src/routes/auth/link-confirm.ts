import { Router } from 'express';
import { authRateLimitMiddleware } from '../../middleware/auth-rate-limit';
import { confirmLinkAccount, decodeLinkState } from '../../services/auth/link-account.service';
import { ClerkAuthAdapter } from '@lyftrr/auth';
import { getDb, schema } from '../../db';
import { eq } from 'drizzle-orm';
import type { OAuthProvider, LinkAccountConfirmResponse } from '@lyftrr/types';
import { REDIRECT_PATHS } from '@lyftrr/constants';

export const linkConfirmRouter = Router();

linkConfirmRouter.use(authRateLimitMiddleware);

const clerkAdapter = new ClerkAuthAdapter();

// POST /api/auth/link-confirm
// Verifies Clerk session token → looks up DB user → links secondary provider → audit log
linkConfirmRouter.post('/', async (req, res): Promise<void> => {
  const { state, provider } = req.body as { state?: string; provider?: string };

  if (!state || !provider) {
    res.status(400).json({ success: false, error: 'Missing state or provider', code: 'STATE_MISMATCH' });
    return;
  }

  const decoded = decodeLinkState(state);
  if (!decoded) {
    res.status(400).json({ success: false, error: 'Invalid state format', code: 'STATE_MISMATCH' });
    return;
  }

  // Verify Clerk Bearer token
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'Unauthorized', code: 'UNAUTHORIZED' });
    return;
  }

  const authUser = await clerkAdapter.verifyToken(authHeader.slice(7));
  if (!authUser) {
    res.status(401).json({ success: false, error: 'Invalid session', code: 'UNAUTHORIZED' });
    return;
  }

  const db = getDb();

  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.clerk_id, authUser.clerkId))
    .limit(1);

  if (!user) {
    res.status(404).json({ success: false, error: 'User not found', code: 'INTERNAL_ERROR' });
    return;
  }

  const pendingProvider = provider as OAuthProvider;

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

  const redirectTo = user.user_type === 'lifter' ? REDIRECT_PATHS.LIFTER_HOME : REDIRECT_PATHS.RISER_HOME;
  const response: LinkAccountConfirmResponse = {
    success:        true,
    linkedProvider: pendingProvider,
    redirectTo,
  };

  res.json(response);
});
