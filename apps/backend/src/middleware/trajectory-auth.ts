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
      return toAuthContextIfActive(row);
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
  if (!row) {
    const provisioned = await provisionLocalUser(sub);
    return provisioned ? toAuthContextIfActive(provisioned) : null;
  }

  return toAuthContextIfActive(row);
}

/**
 * LOCAL DEV ONLY, behind `LOCAL_AUTO_PROVISION_USERS`. Off in every other
 * environment, where the webhook and `ensureUserFromClerk` do this properly.
 *
 * The token is already cryptographically verified by the time this runs, so
 * the `sub` is trustworthy; what is missing is only the local row. The email
 * is synthesised under the reserved `.invalid` TLD so it can never collide
 * with, or be mistaken for, a real address.
 */
async function provisionLocalUser(
  clerkUserId: string,
): Promise<typeof users.$inferSelect | null> {
  if (!config.LOCAL_AUTO_PROVISION_USERS) return null;
  const { insertUserIfPossible } = await import(
    '../services/user-provisioning.service'
  );
  const { insertDefaultUserSettings } = await import(
    '../services/user-settings.service'
  );
  const created = await insertUserIfPossible(getDb(), {
    clerk_id: clerkUserId,
    email: `${clerkUserId.toLowerCase()}@local.invalid`,
    name: 'Local Dev User',
    user_type: 'riser',
  });
  if (!created) return null;
  await insertDefaultUserSettings(created.id);
  console.warn(
    '[trajectory-auth] LOCAL_AUTO_PROVISION_USERS created a users row:',
    JSON.stringify({ userId: created.id }),
  );
  return created;
}

// Any non-active account (suspended by an admin, or deleted via self-serve
// account deletion) is rejected here — the single choke point every non-admin
// route resolves its caller through — rather than in each of the ~12 call
// sites individually. Treated identically to "not authenticated" (null)
// rather than a distinct signal: this is a login/action gate only, it does
// not cascade to existing sessions/payments/disputes, and it deliberately
// does not carry a "why" back to callers that never asked for that today.
function toAuthContextIfActive(row: typeof users.$inferSelect): TrajectoryAuthContext | null {
  if (row.account_status !== 'active') return null;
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
