import { Worker } from 'bullmq';
import type { EscrowReleaseJobData } from './escrow-release.queue';
import { releaseEscrow } from '../services/session-payment';
import { getRedisConnection } from './redis-connection';

export function startEscrowReleaseWorker(): Worker<EscrowReleaseJobData> {
  const worker = new Worker<EscrowReleaseJobData>(
    'escrow_release',
    async (job) => {
      await releaseEscrow(job.data.sessionPaymentId);
    },
    {
      connection: getRedisConnection(),
      concurrency: 5,
    },
  );

  worker.on('completed', (job) => {
    console.log(`[escrow-release-worker] released sessionPaymentId=${job.data.sessionPaymentId}`);
  });

  worker.on('failed', (job, err) => {
    console.error('[escrow-release-worker] job failed', {
      jobId: job?.id,
      sessionPaymentId: job?.data?.sessionPaymentId,
      err: err.message,
    });
  });

  return worker;
}
