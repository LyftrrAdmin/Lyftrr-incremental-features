import { Worker, type Job } from 'bullmq';
import { recordShareVisit } from '../services/share.service';
import { getRedisConnection } from './redis-connection';
import type { ShareVisitJobData } from './share-attribution.queue';

export function startShareAttributionWorker(): Worker<ShareVisitJobData> {
  const worker = new Worker<ShareVisitJobData>(
    'feed_share_attribution',
    async (job: Job<ShareVisitJobData>) => {
      await recordShareVisit(job.data);
    },
    { connection: getRedisConnection(), concurrency: 5 },
  );
  worker.on('failed', (job, err) => {
    console.error('[share-attribution-worker] job failed', { jobId: job?.id, err: err.message });
  });
  return worker;
}
