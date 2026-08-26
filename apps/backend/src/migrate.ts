import 'dotenv/config';

import path from 'path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { config } from './config';
import { getDb, closeDb, ensureAuditTrigger, ensureLifterMatchIndexTriggers } from './db';
import { runPostMigrationBootstrap } from './db/bootstrap';

// Standalone migration entrypoint (Cloud Run Job `lyftrr-migrate`): applies Drizzle
// migrations + the audit trigger, then exits. CI executes this job to completion
// BEFORE deploying new API/worker revisions, so exactly one migrator runs per deploy
// (boot-time migrations race under Cloud Run autoscaling). Idempotent — safe to re-run.

async function main() {
  await migrate(getDb(), {
    migrationsFolder: path.join(__dirname, 'db/migrations'),
  });
  await ensureAuditTrigger(config.DATABASE_URL);
  await ensureLifterMatchIndexTriggers(config.DATABASE_URL);
  await runPostMigrationBootstrap(getDb());
  console.log('[lyftrr-migrate] migrations up to date');
  await closeDb();
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[lyftrr-migrate] migration failed', err);
    process.exit(1);
  });
