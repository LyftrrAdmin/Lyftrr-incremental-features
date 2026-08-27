import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { users } from '../db/schema';

/**
 * Resolves the caller's admin status and DB ``users.id`` in a single pass:
 * verify the Clerk token, then read the matching ``users`` row once. A caller is
 * an admin via either Clerk ``privateMetadata.role === 'admin'`` or
 * ``users.is_admin === true``. Returns ``isAdmin: false`` for any missing/invalid
 * token. ``userId`` is ``null`` when no DB row matches the verified Clerk id.
 */
async function resolveAdmin(
  req: Request,
): Promise<{ isAdmin: boolean; userId: string | null }> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) return { isAdmin: false, userId: null };

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const { verifyToken, createClerkClient } = await import('@clerk/backend');
    const payload = await verifyToken(token, {
      secretKey: process.env['CLERK_SECRET_KEY'],
    });
    const clerkUserId = payload.sub;
    if (!clerkUserId) return { isAdmin: false, userId: null };

    const clerk = createClerkClient({
      secretKey: process.env['CLERK_SECRET_KEY'],
    });
    const clerkUser = await clerk.users.getUser(clerkUserId);
    const meta = clerkUser.privateMetadata as Record<string, unknown> | undefined;
    const clerkRoleAdmin = meta?.['role'] === 'admin';

    const db = getDb();
    const [row] = await db
      .select({ id: users.id, is_admin: users.is_admin })
      .from(users)
      .where(eq(users.clerk_id, clerkUserId))
      .limit(1);

    return {
      isAdmin: clerkRoleAdmin || row?.is_admin === true,
      userId: row?.id ?? null,
    };
  } catch {
    return { isAdmin: false, userId: null };
  }
}

/** True when the caller is an admin (Clerk role or ``users.is_admin``). */
export async function checkIsAdmin(req: Request): Promise<boolean> {
  return (await resolveAdmin(req)).isAdmin;
}

export async function requireAdmin(req: Request, res: Response): Promise<boolean> {
  return (await requireAdminUser(req, res)) !== null;
}

/**
 * Like {@link requireAdmin}, but also returns the admin's DB ``users.id`` for
 * callers that need the actor id (e.g. an audit log). Writes the 401/403
 * response and returns ``null`` when the caller is not an admin. On success
 * ``userId`` is ``null`` only when the caller is an admin via Clerk
 * ``privateMetadata`` but has no matching DB row.
 */
export async function requireAdminUser(
  req: Request,
  res: Response,
): Promise<{ userId: string | null } | null> {
  if (!req.headers['authorization']?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }

  const { isAdmin, userId } = await resolveAdmin(req);
  if (!isAdmin) {
    res.status(403).json({ error: 'forbidden' });
    return null;
  }
  return { userId };
}

/**
 * Like {@link requireAdminUser}, but additionally requires the caller's DB
 * row to have `is_owner = true` — the protected root-admin account. Used by
 * routes/admin/admins.ts's promote/demote (owner-only per product decision
 * 2026-08-26): any admin can view the admins list, but only the owner can
 * grant/revoke admin rights. Writes 401/403 and returns `null` on failure,
 * same as requireAdminUser.
 */
export async function requireOwnerUser(
  req: Request,
  res: Response,
): Promise<{ userId: string } | null> {
  const admin = await requireAdminUser(req, res);
  if (!admin) return null; // requireAdminUser already wrote 401/403

  if (!admin.userId) {
    res.status(403).json({ error: 'owner_required' });
    return null;
  }

  const db = getDb();
  const [row] = await db
    .select({ is_owner: users.is_owner })
    .from(users)
    .where(eq(users.id, admin.userId))
    .limit(1);

  if (!row?.is_owner) {
    res.status(403).json({ error: 'owner_required' });
    return null;
  }
  return { userId: admin.userId };
}
