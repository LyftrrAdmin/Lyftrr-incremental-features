import { Job, Worker } from 'bullmq';
import { buildRiserMatchCache } from '../services/lifter-match.service';
import { getRedisConnection } from './redis-connection';
import type { LifterMatchCacheJobData } from './lifter-match-cache.queue';

export function startLifterMatchCacheWorker(): Worker<LifterMatchCacheJobData> {
  const worker = new Worker<LifterMatchCacheJobData>(
    'lifter_match_cache_build',
    async (job: Job<LifterMatchCacheJobData>) => {
      const count = await buildRiserMatchCache(job.data.riserId);
      console.log('[lifter-match-cache-worker] built cache', {
        riserId: job.data.riserId,
        scored: count,
      });
    },
    { connection: getRedisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    console.error('[lifter-match-cache-worker] job failed', {
      jobId: job?.id,
      riserId: job?.data.riserId,
      err: err.message,
    });
  });

  return worker;
}
