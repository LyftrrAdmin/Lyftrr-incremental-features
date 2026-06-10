import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { users } from '../db/schema';

/**
 * Returns true when the caller is an admin via either:
 * - Clerk ``privateMetadata.role === 'admin'``, or
 * - ``users.is_admin === true`` on the matching DB row.
 */
export async function checkIsAdmin(req: Request): Promise<boolean> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) return false;

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const { verifyToken, createClerkClient } = await import('@clerk/backend');
    const payload = await verifyToken(token, {
      secretKey: process.env['CLERK_SECRET_KEY'],
    });
    const clerkUserId = payload.sub;
    if (!clerkUserId) return false;

    const clerk = createClerkClient({
      secretKey: process.env['CLERK_SECRET_KEY'],
    });
    const user = await clerk.users.getUser(clerkUserId);
    const meta = user.privateMetadata as Record<string, unknown> | undefined;
    if (meta?.['role'] === 'admin') return true;

    const db = getDb();
    const [row] = await db
      .select({ is_admin: users.is_admin })
      .from(users)
      .where(eq(users.clerk_id, clerkUserId))
      .limit(1);
    return row?.is_admin === true;
  } catch {
    return false;
  }
}

export async function requireAdmin(req: Request, res: Response): Promise<boolean> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'unauthorized' });
    return false;
  }

  const isAdmin = await checkIsAdmin(req);
  if (!isAdmin) {
    res.status(403).json({ error: 'forbidden' });
    return false;
  }
  return true;
}
