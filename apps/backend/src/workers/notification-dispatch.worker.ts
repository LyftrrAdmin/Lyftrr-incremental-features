import { Worker } from 'bullmq';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { devicePushTokens, users } from '../db/schema';
import { isEmailConfigured, sendEmail } from '../lib/postmark';
import { isPushConfigured, sendPush, PushTokenInvalidError } from '../lib/push';
import { getRedisConnection } from './redis-connection';
import type { NotificationDispatchJobData } from './notification-dispatch.queue';

export function startNotificationDispatchWorker(): void {
  const worker = new Worker<NotificationDispatchJobData>(
    'notification_dispatch',
    async (job) => {
      const { userId, title, message, channels } = job.data;
      const db = getDb();

      if (channels.push) {
        if (!isPushConfigured()) {
          console.warn('[notification-dispatch-worker] APNs not configured — skipped push', { userId });
        } else {
          const tokens = await db
            .select({ token: devicePushTokens.token })
            .from(devicePushTokens)
            .where(eq(devicePushTokens.user_id, userId));
          for (const { token } of tokens) {
            try {
              await sendPush({ deviceToken: token, title, body: message });
            } catch (err) {
              if (err instanceof PushTokenInvalidError) {
                // Uninstalled app / expired token — APNs told us not to retry it.
                await db.delete(devicePushTokens).where(eq(devicePushTokens.token, token));
              } else {
                console.error('[notification-dispatch-worker] push send failed', {
                  userId,
                  err: err instanceof Error ? err.message : String(err),
                });
              }
            }
          }
        }
      }

      if (channels.email) {
        if (!isEmailConfigured()) {
          console.warn('[notification-dispatch-worker] Postmark not configured — skipped email', { userId });
        } else {
          const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
          if (user) {
            try {
              await sendEmail({ to: user.email, subject: title, textBody: message });
            } catch (err) {
              console.error('[notification-dispatch-worker] email send failed', {
                userId,
                err: err instanceof Error ? err.message : String(err),
              });
            }
          }
        }
      }
    },
    { connection: getRedisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    console.error('[notification-dispatch-worker] job failed', { jobId: job?.id, err: err.message });
  });
}
