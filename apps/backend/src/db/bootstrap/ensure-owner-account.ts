import { eq } from 'drizzle-orm';
import pino from 'pino';
import { config } from '../../config';
import type { DrizzleDB } from '../index';
import * as schema from '../schema';
import { ensureUserFromClerk } from '../../services/user-provisioning.service';
import { syncClerkAdminMetadata } from '../../lib/clerk-admin-sync';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'ensure-owner-account' },
});

/**
 * Idempotently guarantees a protected root-admin ("owner") account exists,
 * from OWNER_EMAIL/OWNER_DEFAULT_PASSWORD. Run on every deploy (see
 * db/bootstrap/index.ts) — safe to re-run: it never recreates an existing
 * Clerk user, never touches the password after first creation, and only
 * flips is_admin/is_owner when they aren't already true (self-heals a flag
 * that was somehow reset, without re-provisioning anything).
 *
 * Reuses ensureUserFromClerk (user-provisioning.service.ts) for the actual
 * DB row creation — same referral-code generation, default user_settings,
 * and audit-log conventions every other signup goes through — rather than a
 * parallel insert path.
 */
export async function ensureOwnerAccount(db: DrizzleDB): Promise<void> {
  const { OWNER_EMAIL, OWNER_DEFAULT_PASSWORD } = config;
  if (!OWNER_EMAIL || !OWNER_DEFAULT_PASSWORD) {
    log.info({ event: 'ensure_owner_account.skipped', reason: 'not_configured' });
    return;
  }

  const [existingRow] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, OWNER_EMAIL))
    .limit(1);

  if (existingRow) {
    if (!existingRow.is_admin || !existingRow.is_owner) {
      await db
        .update(schema.users)
        .set({ is_admin: true, is_owner: true })
        .where(eq(schema.users.id, existingRow.id));
      await syncClerkAdminMetadata(existingRow.clerk_id, true);
      log.warn({ event: 'ensure_owner_account.self_healed', userId: existingRow.id });
    } else {
      log.info({ event: 'ensure_owner_account.already_present', userId: existingRow.id });
    }
    return;
  }

  const { createClerkClient } = await import('@clerk/backend');
  const clerk = createClerkClient({ secretKey: config.CLERK_SECRET_KEY });

  const { data: existingClerkUsers } = await clerk.users.getUserList({
    emailAddress: [OWNER_EMAIL],
  });
  let clerkUserId = existingClerkUsers[0]?.id;

  if (!clerkUserId) {
    const created = await clerk.users.createUser({
      emailAddress: [OWNER_EMAIL],
      password: OWNER_DEFAULT_PASSWORD,
    });
    clerkUserId = created.id;
    log.info({ event: 'ensure_owner_account.clerk_user_created', clerkUserId });
  }

  const row = await ensureUserFromClerk(clerkUserId);
  if (!row) {
    throw new Error(`ensure_owner_account: failed to materialize a users row for clerk_id=${clerkUserId}`);
  }

  await db
    .update(schema.users)
    .set({ is_admin: true, is_owner: true })
    .where(eq(schema.users.id, row.id));
  await syncClerkAdminMetadata(clerkUserId, true);

  log.info({ event: 'ensure_owner_account.created', userId: row.id, clerkUserId });
}
