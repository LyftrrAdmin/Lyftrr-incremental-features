import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

export interface SubscriptionActivationJobData {
  subscriptionRecordId: string;
}

const QUEUE_NAME = 'subscription_activation';

let _queue: Queue<SubscriptionActivationJobData> | null = null;

export function getSubscriptionActivationQueue(): Queue<SubscriptionActivationJobData> {
  if (!_queue) {
    _queue = new Queue<SubscriptionActivationJobData>(QUEUE_NAME, {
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

/** Schedule a queued subscription_records row to activate at `activateAt`. Returns the BullMQ job ID. */
export async function scheduleSubscriptionActivation(
  subscriptionRecordId: string,
  activateAt: Date,
): Promise<string> {
  const queue = getSubscriptionActivationQueue();
  // BullMQ rejects custom job IDs containing ':' (its Redis key separator), so use '-'.
  const jobId = `subactivate-${subscriptionRecordId}`;
  const delay = Math.max(0, activateAt.getTime() - Date.now());
  const job = await queue.add('activate', { subscriptionRecordId }, { jobId, delay });
  return job.id ?? jobId;
}

/** Cancel a pending activation job (e.g. if the reward is revoked before it fires). */
export async function cancelSubscriptionActivation(jobId: string): Promise<void> {
  const queue = getSubscriptionActivationQueue();
  const job = await queue.getJob(jobId);
  if (job) {
    await job.remove();
  }
}
