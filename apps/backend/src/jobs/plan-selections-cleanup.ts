import 'dotenv/config';

import { runPlanSelectionsCleanup } from '../workers';
import { getDb, closeDb } from '../db';

// Standalone cleanup entrypoint (Cloud Run Job `lyftrr-plan-selections-cleanup`,
// triggered nightly by Cloud Scheduler at 02:00 UTC): deletes expired
// plan_selections rows and exits. Replaces the in-process setTimeout scheduler,
// which assumes one always-on process (untrue on Cloud Run). Idempotent.

async function main() {
  const result = await runPlanSelectionsCleanup(getDb());
  console.log(
    `[plan-selections-cleanup-job] deleted ${result.deletedCount} expired rows`,
  );
  await closeDb();
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[plan-selections-cleanup-job] failed', err);
    process.exit(1);
  });
