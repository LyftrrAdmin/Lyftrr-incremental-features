import { Router } from 'express';
import { authRateLimitMiddleware } from '../../middleware/auth-rate-limit';

export const linkRouter = Router();

linkRouter.use(authRateLimitMiddleware);

// GET /api/auth/link — superseded.
// OAuth re-auth for account linking is now initiated on the frontend via Clerk's
// authenticateWithRedirect. After re-auth completes, the frontend POSTs to
// /api/auth/link-confirm to persist the linked provider in our DB.
linkRouter.get('/', (_req, res): void => {
  res.status(410).json({
    success: false,
    error:   'Use the frontend link-account flow with Clerk OAuth',
    code:    'GONE',
  });
});
