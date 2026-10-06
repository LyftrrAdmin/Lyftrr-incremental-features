import { Worker } from 'bullmq';
import { runSubscriptionExpirySweep } from '../services/subscription-expiry.service';
import { getRedisConnection } from './redis-connection';

export function startSubscriptionExpiryWorker(): Worker {
  const worker = new Worker(
    'subscription_expiry_sweep',
    async () => {
      const result = await runSubscriptionExpirySweep();
      console.log('[subscription-expiry-worker] swept', result);
    },
    { connection: getRedisConnection(), concurrency: 1 },
  );

  worker.on('failed', (job, err) => {
    console.error('[subscription-expiry-worker] job failed', { jobId: job?.id, err: err.message });
  });

  return worker;
}
