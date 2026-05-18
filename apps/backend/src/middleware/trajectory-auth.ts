import type { Request } from 'express';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { users } from '../db/schema';
import { config } from '../config';

export type TrajectoryAuthContext = {
  userId: string;
  clerkId: string;
  plan: string;
  userType: 'riser' | 'lifter' | 'both';
};

/**
 * Resolves the authenticated user for trajectory routes.
 * - Production-like: ``x-clerk-user-id`` header → users row (same pattern as ``/api/auth/status``).
 * - Tests / dev: ``x-lyftrr-test-user-id`` = internal users.id when ``NODE_ENV === 'test'``.
 */
export async function authenticateTrajectoryRequest(
  req: Request,
): Promise<TrajectoryAuthContext | null> {
  const db = getDb();

  if (config.NODE_ENV === 'test') {
    const testUid = req.headers['x-lyftrr-test-user-id'] as string | undefined;
    if (testUid) {
      const [row] = await db
        .select()
        .from(users)
        .where(eq(users.id, testUid))
        .limit(1);
      if (!row) return null;
      return {
        userId: row.id,
        clerkId: row.clerk_id,
        plan: row.plan,
        userType: row.user_type as TrajectoryAuthContext['userType'],
      };
    }
  }

  const clerkUserId = req.headers['x-clerk-user-id'] as string | undefined;
  if (!clerkUserId) {
    const authHeader = req.headers['authorization'];
    const secret = process.env['CLERK_SECRET_KEY'];
    if (
      authHeader?.startsWith('Bearer ') &&
      secret &&
      config.NODE_ENV !== 'test'
    ) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token) {
        try {
          const { verifyToken } = await import('@clerk/backend');
          const payload = await verifyToken(token, { secretKey: secret });
          const sub = payload?.sub;
          if (typeof sub === 'string' && sub) {
            const [row] = await db
              .select()
              .from(users)
              .where(eq(users.clerk_id, sub))
              .limit(1);
            if (!row) return null;
            return {
              userId: row.id,
              clerkId: row.clerk_id,
              plan: row.plan,
              userType: row.user_type as TrajectoryAuthContext['userType'],
            };
          }
        } catch {
          return null;
        }
      }
    }
    return null;
  }

  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.clerk_id, clerkUserId))
    .limit(1);
  if (!row) return null;

  return {
    userId: row.id,
    clerkId: row.clerk_id,
    plan: row.plan,
    userType: row.user_type as TrajectoryAuthContext['userType'],
  };
}

export function requireRiserOrBoth(ctx: TrajectoryAuthContext): boolean {
  return ctx.userType === 'riser' || ctx.userType === 'both';
}

export function requireLifterOrBoth(ctx: TrajectoryAuthContext): boolean {
  return ctx.userType === 'lifter' || ctx.userType === 'both';
}
