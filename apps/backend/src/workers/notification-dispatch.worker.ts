import { Worker } from 'bullmq';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { devicePushTokens, users } from '../db/schema';
import { getEmailProvider } from '../lib/email';
import { renderNotificationEmail } from '../lib/email/templates/notification';
import { isPushConfigured, sendPush, PushTokenInvalidError } from '../lib/push';
import { isFcmConfigured, sendFcmPush, FcmTokenInvalidError } from '../lib/fcm';
import { getRedisConnection } from './redis-connection';
import type { NotificationDispatchJobData } from './notification-dispatch.queue';

/** Sends to every token in `tokens` via `send`, deleting any token `isInvalid`
 * flags as unregistered/expired and logging (not throwing on) any other
 * per-token failure — one bad token must never block the rest of the batch. */
async function dispatchToTokens(
  db: ReturnType<typeof getDb>,
  tokens: string[],
  send: (token: string) => Promise<void>,
  isInvalid: (err: unknown) => boolean,
  logCtx: Record<string, unknown>,
): Promise<void> {
  for (const token of tokens) {
    try {
      await send(token);
    } catch (err) {
      if (isInvalid(err)) {
        await db.delete(devicePushTokens).where(eq(devicePushTokens.token, token));
      } else {
        console.error('[notification-dispatch-worker] push send failed', {
          ...logCtx,
          err: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}

/** Core job logic, extracted from the BullMQ processor so it's unit-testable
 * directly (mirrors workers/session-reliability.worker.ts's convention). */
export async function processNotificationDispatchJob(data: NotificationDispatchJobData): Promise<void> {
  const { userId, title, message, channels } = data;
  const db = getDb();

  if (channels.push) {
    const tokenRows = await db
      .select({ token: devicePushTokens.token, platform: devicePushTokens.platform })
      .from(devicePushTokens)
      .where(eq(devicePushTokens.user_id, userId));
    const iosTokens = tokenRows.filter((t) => t.platform === 'ios').map((t) => t.token);
    const androidTokens = tokenRows.filter((t) => t.platform === 'android').map((t) => t.token);

    if (iosTokens.length > 0) {
      if (!isPushConfigured()) {
        console.warn('[notification-dispatch-worker] APNs not configured — skipped push', { userId, platform: 'ios' });
      } else {
        await dispatchToTokens(
          db,
          iosTokens,
          (token) => sendPush({ deviceToken: token, title, body: message }),
          (err) => err instanceof PushTokenInvalidError,
          { userId, platform: 'ios' },
        );
      }
    }

    if (androidTokens.length > 0) {
      if (!isFcmConfigured()) {
        console.warn('[notification-dispatch-worker] FCM not configured — skipped push', { userId, platform: 'android' });
      } else {
        await dispatchToTokens(
          db,
          androidTokens,
          (token) => sendFcmPush({ deviceToken: token, title, body: message }),
          (err) => err instanceof FcmTokenInvalidError,
          { userId, platform: 'android' },
        );
      }
    }
  }

  if (channels.email) {
    if (!getEmailProvider().isConfigured()) {
      console.warn('[notification-dispatch-worker] email provider not configured — skipped email', { userId });
    } else {
      const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
      if (user) {
        try {
          const { html, text } = renderNotificationEmail(title, message);
          await getEmailProvider().send({ to: user.email, subject: title, htmlBody: html, textBody: text });
        } catch (err) {
          console.error('[notification-dispatch-worker] email send failed', {
            userId,
            err: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
  }
}

export function startNotificationDispatchWorker(): Worker<NotificationDispatchJobData> {
  const worker = new Worker<NotificationDispatchJobData>(
    'notification_dispatch',
    (job) => processNotificationDispatchJob(job.data),
    { connection: getRedisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    console.error('[notification-dispatch-worker] job failed', { jobId: job?.id, err: err.message });
  });

  return worker;
}
