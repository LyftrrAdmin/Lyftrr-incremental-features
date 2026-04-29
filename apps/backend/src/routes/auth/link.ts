import { Router } from 'express';
import { authRateLimitMiddleware } from '../../middleware/auth-rate-limit';
import { REDIRECT_PATHS } from '@lyftrr/constants';

export const linkRouter = Router();

linkRouter.use(authRateLimitMiddleware);

// GET /api/auth/link-account
// Initiates the Link Account re-auth flow.
// Encodes link intent in state and redirects to original provider for re-auth.
linkRouter.get('/', (req, res): void => {
  const originalProvider = req.query['originalProvider'] as string;
  const pendingProviderId = req.query['pendingProviderId'] as string;
  const nonce = req.query['nonce'] as string;

  if (!originalProvider || !pendingProviderId || !nonce) {
    res.status(400).json({ success: false, error: 'Missing required params', code: 'STATE_MISMATCH' });
    return;
  }

  const linkState = `${nonce}:link:${pendingProviderId}`;
  const oauthUrl = `/api/auth/initiate?provider=${originalProvider}&state=${encodeURIComponent(linkState)}`;
  res.redirect(302, oauthUrl);
});
