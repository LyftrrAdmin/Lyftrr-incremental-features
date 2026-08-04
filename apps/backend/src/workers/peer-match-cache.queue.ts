import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

export interface PeerMatchCacheJobData {
  riserId: string;
}

const QUEUE_NAME = 'peer_match_cache_build';

let _queue: Queue<PeerMatchCacheJobData> | null = null;

export function getPeerMatchCacheQueue(): Queue<PeerMatchCacheJobData> {
  if (!_queue) {
    _queue = new Queue<PeerMatchCacheJobData>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5_000 },
        // Keyed by riser id, reused every rebuild — must remove immediately so a
        // completed/failed job on record never silently blocks the next enqueue
        // (see lifter-match-cache.queue.ts's identical reasoning).
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
  }
  return _queue;
}

/** Enqueues a background build of a Riser's peer-match-score cache. Keyed by
 * riser id — calling again while a build is pending/running is a no-op. */
export async function schedulePeerMatchCacheBuild(riserId: string): Promise<void> {
  const queue = getPeerMatchCacheQueue();
  await queue.add('build', { riserId }, { jobId: `peer-cache-build-${riserId}` });
}
