import { config } from '../config';

/**
 * Keeps both existing admin-check conventions in sync on a Clerk user: DB
 * `users.is_admin` (checked by lib/require-admin.ts) is the caller's
 * responsibility — this only syncs the Clerk-side signals so proxy.ts's
 * fast-path (publicMetadata.isAdmin) and require-admin.ts's legacy check
 * (privateMetadata.role) never disagree with the DB. Used by both
 * db/bootstrap/ensure-owner-account.ts and routes/admin/admins.ts's
 * promote/demote — one place to set Clerk admin metadata, not two.
 */
export async function syncClerkAdminMetadata(clerkUserId: string, isAdmin: boolean): Promise<void> {
  const { createClerkClient } = await import('@clerk/backend');
  const clerk = createClerkClient({ secretKey: config.CLERK_SECRET_KEY });

  await clerk.users.updateUserMetadata(clerkUserId, {
    publicMetadata: { isAdmin },
    privateMetadata: { role: isAdmin ? 'admin' : null },
  });
}
