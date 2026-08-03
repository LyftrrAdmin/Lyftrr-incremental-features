import { Worker } from 'bullmq';
import type { SubscriptionActivationJobData } from './subscription-activation.queue';
import { activateQueuedSubscription } from '../services/referral.service';
import { getRedisConnection } from './redis-connection';

export function startSubscriptionActivationWorker(): Worker<SubscriptionActivationJobData> {
  const worker = new Worker<SubscriptionActivationJobData>(
    'subscription_activation',
    async (job) => {
      await activateQueuedSubscription(job.data.subscriptionRecordId);
    },
    {
      connection: getRedisConnection(),
      concurrency: 5,
    },
  );

  worker.on('completed', (job) => {
    console.log(`[subscription-activation-worker] activated subscriptionRecordId=${job.data.subscriptionRecordId}`);
  });

  worker.on('failed', (job, err) => {
    console.error('[subscription-activation-worker] job failed', {
      jobId: job?.id,
      subscriptionRecordId: job?.data?.subscriptionRecordId,
      err: err.message,
    });
  });

  return worker;
}
