import { Worker } from 'bullmq';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { sessions } from '../db/schema';
import { dispatchNotification } from '../services/notification-dispatch.service';
import { fetchSessionParties } from '../services/session-lifecycle-notifications';
import { getRedisConnection } from './redis-connection';
import type { SessionReminderJobData, ReminderTier } from './session-reminder.queue';
import type { NotificationType } from '../services/notification-dispatch.service';

const TIER_TO_NOTIFICATION_TYPE: Record<ReminderTier, NotificationType> = {
  '24h': 'session_reminder_24h',
  '1h':  'session_reminder_1h',
  '15m': 'session_reminder_15m',
};

const TIER_LABEL: Record<ReminderTier, string> = {
  '24h': 'tomorrow',
  '1h':  'in 1 hour',
  '15m': 'in 15 minutes',
};

/** Core job logic, extracted so it's unit-testable directly. No attachment —
 * the .ics calendar invite already went out once with the booking-confirmation
 * email; a reminder is a plain nudge. */
export async function processSessionReminderJob(data: SessionReminderJobData): Promise<void> {
  const db = getDb();
  // Defensive re-check at fire time too, not just at schedule time — covers
  // the race where a cancellation's job.remove() lost a lock race against
  // this exact job starting to process.
  const [session] = await db
    .select({ status: sessions.status })
    .from(sessions)
    .where(eq(sessions.id, data.sessionId))
    .limit(1);
  if (session?.status !== 'SCHEDULED' && session?.status !== 'ACCEPTED') {
    console.log('[session-reminder-worker] skipped — session no longer scheduled', {
      sessionId: data.sessionId,
      tier: data.tier,
      status: session?.status,
    });
    return;
  }

  const parties = await fetchSessionParties(data.sessionId);
  if (!parties) return;

  const type = TIER_TO_NOTIFICATION_TYPE[data.tier];
  const label = parties.offeringTitle ?? 'your Lyftrr session';
  const when = TIER_LABEL[data.tier];

  await dispatchNotification({
    userId: parties.riser.id,
    type,
    payload: { message: `Your session (${label}) with ${parties.lifter.name} starts ${when}.` },
  });
  await dispatchNotification({
    userId: parties.lifter.id,
    type,
    payload: { message: `Your session (${label}) with ${parties.riser.name} starts ${when}.` },
  });
}

export function startSessionReminderWorker(): Worker<SessionReminderJobData> {
  const worker = new Worker<SessionReminderJobData>(
    'session_reminder',
    (job) => processSessionReminderJob(job.data),
    { connection: getRedisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    console.error('[session-reminder-worker] job failed', {
      jobId: job?.id,
      sessionId: job?.data?.sessionId,
      tier: job?.data?.tier,
      attemptsMade: job?.attemptsMade,
      err: err.message,
    });
  });

  return worker;
}
