import type { Request, Response } from 'express';
import { config } from '../config';
import {
  authenticateTrajectoryRequest,
  type TrajectoryAuthContext,
} from '../middleware/trajectory-auth';
import { checkIsAdmin } from './require-admin';

export type ResetAuthContext = TrajectoryAuthContext & { isAdmin: boolean };

/**
 * Authorizes ``DELETE /api/users/me/reset`` (caller resets their own account).
 *
 * - Non-production: any authenticated user may reset themselves.
 * - Production: admin only.
 */
export async function requireSelfUserReset(
  req: Request,
  res: Response,
  targetUserId: string,
): Promise<ResetAuthContext | null> {
  const caller = await authenticateTrajectoryRequest(req);
  if (!caller) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }

  const isAdmin = await checkIsAdmin(req);
  const isProduction = config.NODE_ENV === 'production';

  if (isProduction && !isAdmin) {
    res.status(403).json({ error: 'forbidden' });
    return null;
  }

  if (caller.userId !== targetUserId) {
    res.status(403).json({ error: 'forbidden' });
    return null;
  }

  return { ...caller, isAdmin };
}

/**
 * Authorizes ``DELETE /api/users/:userId/reset`` (reset by explicit id).
 * Admin only in all environments (Clerk admin role or ``users.is_admin``).
 */
export async function requireAdminUserReset(
  req: Request,
  res: Response,
): Promise<ResetAuthContext | null> {
  const caller = await authenticateTrajectoryRequest(req);
  if (!caller) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }

  const isAdmin = await checkIsAdmin(req);
  if (!isAdmin) {
    res.status(403).json({ error: 'forbidden' });
    return null;
  }

  return { ...caller, isAdmin: true };
}
