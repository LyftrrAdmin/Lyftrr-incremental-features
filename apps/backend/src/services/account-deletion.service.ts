import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { users, auditLogs } from '../db/schema';
import { config } from '../config';

export class AccountDeletionDisabledError extends Error {
  constructor() { super('delete_account_disabled'); }
}

export class UserAlreadyDeletedError extends Error {
  constructor() { super('already_deleted'); }
}

/**
 * Self-serve account deletion — soft delete only (account_status='deleted'),
 * never a physical row delete: sessions/session_payments/etc reference
 * users.id with onDelete:'restrict', so a hard delete would throw a live FK
 * violation for any user with session history (i.e. most real users). Enforced
 * going forward at the single choke point trajectory-auth.ts's
 * toAuthContextIfActive() (`account_status !== 'active'`).
 *
 * Deliberately separate from the Clerk `user.deleted` webhook path
 * (routes/webhooks/clerk.ts), which hard-deletes the row — that path is for
 * Clerk-dashboard-initiated deletion and is unsafe to reuse here for the
 * reason above.
 */
export async function deleteOwnAccount(
  userId: string,
  clerkId: string,
  reason: string | undefined,
): Promise<void> {
  if (!config.DELETE_ACCOUNT_ENABLED) {
    throw new AccountDeletionDisabledError();
  }

  const db = getDb();
  const [existing] = await db
    .select({ account_status: users.account_status })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (existing?.account_status === 'deleted') {
    throw new UserAlreadyDeletedError();
  }

  const deletedAt = new Date();
  await db
    .update(users)
    .set({
      account_status: 'deleted',
      deleted_at: deletedAt,
      deletion_reason: reason ?? null,
      updated_at: deletedAt,
    })
    .where(eq(users.id, userId));

  await db.insert(auditLogs).values({
    actor_user_id: userId,
    action: 'USER_DELETED',
    entity_type: 'users',
    entity_id: userId,
    metadata: reason ? { reason, self_serve: true } : { self_serve: true },
  });

  // Feed: take down the user's posts/comments and withdraw their reactions. Best-effort - the
  // account_status flip above already hides everything they authored from every feed query.
  try {
    const { handleAccountDeletion } = await import('./moderation.service');
    await handleAccountDeletion(userId);
  } catch (err) {
    console.error('[account-deletion] feed cleanup failed', err);
  }

  // Best-effort defense in depth: lock the Clerk-side account so a still-valid
  // session token can't keep working and future sign-in attempts are blocked
  // at Clerk itself too. The DB-side account_status flip above is the actual
  // authoritative gate every route resolves through — a failure here must not
  // undo it or be reported back as the deletion having failed.
  try {
    const { createClerkClient } = await import('@clerk/backend');
    const clerk = createClerkClient({ secretKey: config.CLERK_SECRET_KEY });
    await clerk.users.banUser(clerkId);
  } catch (err) {
    console.error('[account-deletion] failed to ban Clerk user after self-serve delete', err);
  }
}
