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
 *
 * Authentication is by verified Clerk JWT only: ``Authorization: Bearer <token>``.
 * The token is cryptographically verified and its ``sub`` is used to look up the
 * user. A plaintext ``x-clerk-user-id`` header is intentionally NOT trusted —
 * accepting it without verification would let any caller impersonate any user.
 *
 * Tests / dev: ``x-lyftrr-test-user-id`` = internal users.id, only when
 * ``NODE_ENV === 'test'``.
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
      return toAuthContext(row);
    }
  }

  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) return null;

  const token = authHeader.slice('Bearer '.length).trim();
  const secret = process.env['CLERK_SECRET_KEY'];
  if (!token || !secret) return null;

  let sub: string | undefined;
  try {
    const { verifyToken } = await import('@clerk/backend');
    const payload = await verifyToken(token, { secretKey: secret });
    sub = payload?.sub;
  } catch {
    return null;
  }
  if (typeof sub !== 'string' || !sub) return null;

  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.clerk_id, sub))
    .limit(1);
  if (!row) return null;

  return toAuthContext(row);
}

function toAuthContext(row: typeof users.$inferSelect): TrajectoryAuthContext {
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
