import pino from 'pino';
import type { DrizzleDB } from '../index';
import { ensureDiscoverPlan } from './ensure-discover-plan';
import { ensureOwnerAccount } from './ensure-owner-account';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'db-bootstrap' },
});

/**
 * Runs every idempotent "guarantee this exists" step that must happen after
 * migrations on every deploy — called from both migrate.ts (prod's
 * lyftrr-migrate Cloud Run Job) and index.ts's boot-time migration branch
 * (dev), so it fires exactly once per deploy in both environments.
 *
 * Both failures propagate and fail the deploy, matching the existing "a
 * failed migration fails the deploy" convention:
 * - ensureDiscoverPlan: a missing Discover plan is equivalent to broken
 *   onboarding.
 * - ensureOwnerAccount: it only throws at all when OWNER_EMAIL/
 *   OWNER_DEFAULT_PASSWORD are actually configured but provisioning still
 *   errored (see ensure-owner-account.ts) — an unconfigured environment
 *   returns early there without throwing, so it never reaches here as a
 *   failure.
 */
export async function runPostMigrationBootstrap(db: DrizzleDB): Promise<void> {
  await ensureDiscoverPlan(db);
  log.info({ event: 'bootstrap.discover_plan_ensured' });

  await ensureOwnerAccount(db);
  log.info({ event: 'bootstrap.owner_account_ensured' });
}
