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
 * Gated by config.SELF_ACCOUNT_RESET_ENABLED (default disabled) — set it
 * only in environments where self-serve reset is actually wanted (e.g.
 * dev/QA). Independent of the always-admin-gated
 * ``DELETE /api/users/:userId/reset`` path used by the /reset-user QA tool.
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

  if (!config.SELF_ACCOUNT_RESET_ENABLED) {
    res.status(403).json({ error: 'self_account_reset_disabled' });
    return null;
  }

  const isAdmin = await checkIsAdmin(req);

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
