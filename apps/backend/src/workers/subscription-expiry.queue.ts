import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

const QUEUE_NAME = 'subscription_expiry_sweep';
const SWEEP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
// Fixed job id + name — re-adding on every server start with identical repeat
// options is a no-op to BullMQ, not a duplicate schedule.
const REPEATABLE_JOB_ID = 'subscription-expiry-sweep';

let _queue: Queue | null = null;

export function getSubscriptionExpiryQueue(): Queue {
  if (!_queue) {
    _queue = new Queue(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 20,
        removeOnFail: 20,
      },
    });
  }
  return _queue;
}

/** Idempotent — call on every server start. */
export async function scheduleSubscriptionExpirySweep(): Promise<void> {
  const queue = getSubscriptionExpiryQueue();
  await queue.add(
    'sweep',
    {},
    { jobId: REPEATABLE_JOB_ID, repeat: { every: SWEEP_INTERVAL_MS } },
  );
}
