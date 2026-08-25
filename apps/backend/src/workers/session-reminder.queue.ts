import { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { sessions } from '../db/schema';
import { getRedisConnection } from './redis-connection';

export type ReminderTier = '24h' | '1h' | '15m';

export interface SessionReminderJobData {
  sessionId: string;
  tier: ReminderTier;
}

const QUEUE_NAME = 'session_reminder';

const REMINDER_OFFSETS_MS: Record<ReminderTier, number> = {
  '24h': 24 * 60 * 60 * 1000,
  '1h':  60 * 60 * 1000,
  '15m': 15 * 60 * 1000,
};

const TIERS: readonly ReminderTier[] = ['24h', '1h', '15m'];

let _queue: Queue<SessionReminderJobData> | null = null;

export function getSessionReminderQueue(): Queue<SessionReminderJobData> {
  if (!_queue) {
    _queue = new Queue<SessionReminderJobData>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 100,
        removeOnFail: 50,
      },
    });
  }
  return _queue;
}

function reminderJobId(sessionId: string, tier: ReminderTier): string {
  return `reminder-${tier}-${sessionId}`;
}

/**
 * Schedules the 3 pre-session reminder jobs (T-24h/1h/15m), each firing at an
 * exact instant via BullMQ's delay — Redis carries the "waiting," the DB is
 * only touched once per reminder at actual fire time. Deterministic jobIds
 * mean nothing extra needs to be stored to cancel/reschedule later (mirrors
 * escrow-release.queue.ts's `escrow-${sessionPaymentId}` trick exactly).
 *
 * Re-adding an already-scheduled jobId is a silent BullMQ no-op (it does NOT
 * update the existing job's delay) — so the real safety net against a stray
 * double-call is this function's own status check, not jobId collision.
 */
export async function scheduleSessionReminders(sessionId: string, scheduledAt: Date): Promise<void> {
  const db = getDb();
  const [session] = await db
    .select({ status: sessions.status })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (session?.status !== 'SCHEDULED' && session?.status !== 'ACCEPTED') return;

  const queue = getSessionReminderQueue();
  const now = Date.now();

  for (const tier of TIERS) {
    const fireAt = scheduledAt.getTime() - REMINDER_OFFSETS_MS[tier];
    if (fireAt <= now) continue; // the reminder's window has already passed — don't schedule it
    await queue.add(
      'remind',
      { sessionId, tier },
      { jobId: reminderJobId(sessionId, tier), delay: fireAt - now },
    );
  }
}

/** Revoke any pending reminder jobs for a session — called on cancellation
 * or right before rescheduling (followed by a fresh scheduleSessionReminders
 * call off the new time). Best-effort per tier: a reminder that already fired
 * (job gone) is a no-op; one that's mid-processing right now throws on
 * remove() (a real BullMQ lock-race) — logged and skipped, not fatal. */
export async function cancelSessionReminders(sessionId: string): Promise<void> {
  const queue = getSessionReminderQueue();
  for (const tier of TIERS) {
    try {
      const job = await queue.getJob(reminderJobId(sessionId, tier));
      if (job) await job.remove();
    } catch (err) {
      console.error('[session-reminder] failed to cancel', {
        sessionId,
        tier,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
