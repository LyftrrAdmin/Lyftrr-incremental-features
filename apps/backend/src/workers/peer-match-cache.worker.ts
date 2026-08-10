import { Job, Worker } from 'bullmq';
import { buildPeerMatchCache } from '../services/peer-match.service';
import { getRedisConnection } from './redis-connection';
import type { PeerMatchCacheJobData } from './peer-match-cache.queue';

export function startPeerMatchCacheWorker(): Worker<PeerMatchCacheJobData> {
  const worker = new Worker<PeerMatchCacheJobData>(
    'peer_match_cache_build',
    async (job: Job<PeerMatchCacheJobData>) => {
      const count = await buildPeerMatchCache(job.data.riserId);
      console.log('[peer-match-cache-worker] built cache', { riserId: job.data.riserId, scored: count });
    },
    { connection: getRedisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    console.error('[peer-match-cache-worker] job failed', {
      jobId: job?.id,
      riserId: job?.data.riserId,
      err: err.message,
    });
  });

  return worker;
}
