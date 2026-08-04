import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

const QUEUE_NAME = 'notification_dispatch';

export interface NotificationDispatchJobData {
  userId:   string;
  title:    string;
  message:  string;
  channels: { push: boolean; email: boolean };
}

let _queue: Queue<NotificationDispatchJobData> | null = null;

/** Push/email fan-out for a dispatched notification — in-app delivery (DB row +
 * SSE publish) happens synchronously in notification-dispatch.service.ts; only
 * the network-bound channels are queued, so a slow/down provider can't block
 * the event that triggered the notification. */
export function getNotificationDispatchQueue(): Queue<NotificationDispatchJobData> {
  if (!_queue) {
    _queue = new Queue(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 50,
        removeOnFail: 50,
      },
    });
  }
  return _queue;
}
