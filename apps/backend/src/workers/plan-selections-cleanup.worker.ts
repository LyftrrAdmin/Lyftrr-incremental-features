import { lt } from 'drizzle-orm';
import type { DrizzleDB } from '../db';
import { schema } from '../db';

export interface CleanupJobResult {
  jobId: string;
  startedAt: string;
  deletedCount: number;
  completedAt: string;
}

// Nightly cleanup: delete plan_selections rows where expires_at < NOW().
// Idempotent — safe to run multiple times (DELETE WHERE expires_at < NOW() has no side effects on re-run).
// No PII in log output — only job ID, timestamps, and row counts.
export async function runPlanSelectionsCleanup(db: DrizzleDB): Promise<CleanupJobResult> {
  const jobId = `psc-${Date.now()}`;
  const startedAt = new Date().toISOString();

  const deleted = await (db as any)
    .delete(schema.planSelections)
    .where(lt(schema.planSelections.expires_at, new Date()))
    .returning({ id: schema.planSelections.id });

  const completedAt = new Date().toISOString();
  const result: CleanupJobResult = {
    jobId,
    startedAt,
    deletedCount: deleted.length,
    completedAt,
  };

  console.log('[plan-selections-cleanup]', JSON.stringify(result));
  return result;
}

// Schedules the cleanup to run at 02:00 UTC daily (approximate via setInterval).
// Replace with BullMQ when added to the stack — the runPlanSelectionsCleanup function
// is the worker logic; scheduling is a separate concern.
export function schedulePlanSelectionsCleanup(db: DrizzleDB): NodeJS.Timeout {
  const TWO_AM_MS = 2 * 60 * 60 * 1000;
  const now = new Date();
  const msUntilTwoAm = (() => {
    const nextRun = new Date(now);
    nextRun.setUTCHours(2, 0, 0, 0);
    if (nextRun <= now) nextRun.setUTCDate(nextRun.getUTCDate() + 1);
    return nextRun.getTime() - now.getTime();
  })();

  const timeout = setTimeout(() => {
    runPlanSelectionsCleanup(db).catch((err) =>
      console.error('[plan-selections-cleanup] failed', err),
    );
    // Re-schedule for the next day
    setInterval(
      () => runPlanSelectionsCleanup(db).catch((err) =>
        console.error('[plan-selections-cleanup] failed', err),
      ),
      24 * 60 * 60 * 1000,
    );
  }, msUntilTwoAm);

  return timeout;
}
