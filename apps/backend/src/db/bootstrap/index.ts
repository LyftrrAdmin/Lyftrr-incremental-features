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
 * ensureDiscoverPlan's failure propagates and fails the deploy, matching the
 * existing "a failed migration fails the deploy" convention — a missing
 * Discover plan is equivalent to broken onboarding for every new signup.
 *
 * ensureOwnerAccount's failure does NOT propagate — it's caught and logged
 * at error level instead. Learned the hard way (2026-08-26 dev incident):
 * Clerk rejected a breached/weak OWNER_DEFAULT_PASSWORD with a 422, which
 * crashed the entire backend container, taking down the whole API over a
 * one-time convenience feature. Owner bootstrap is a nice-to-have, not a
 * correctness-critical path like Discover — a bad password value, a
 * transient Clerk API error, or any other owner-bootstrap failure must never
 * be able to take the whole backend down. Someone should still notice and
 * fix it (hence error-level, not silently swallowed), but the API keeps
 * serving everything else in the meantime.
 */
export async function runPostMigrationBootstrap(db: DrizzleDB): Promise<void> {
  await ensureDiscoverPlan(db);
  log.info({ event: 'bootstrap.discover_plan_ensured' });

  try {
    await ensureOwnerAccount(db);
    log.info({ event: 'bootstrap.owner_account_ensured' });
  } catch (err) {
    log.error({ event: 'bootstrap.owner_account_failed', err });
  }
}
