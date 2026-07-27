import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

export interface LifterMatchCacheJobData {
  riserId: string;
}

const QUEUE_NAME = 'lifter_match_cache_build';

let _queue: Queue<LifterMatchCacheJobData> | null = null;

export function getLifterMatchCacheQueue(): Queue<LifterMatchCacheJobData> {
  if (!_queue) {
    _queue = new Queue<LifterMatchCacheJobData>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5_000 },
        // Must remove immediately (not keep-last-N like escrow-release.queue.ts) —
        // this job's jobId is the Riser's id, reused every time their cache needs a
        // rebuild (every skill/profile edit invalidates + re-enqueues), not a
        // one-time-per-entity job like an escrow release. BullMQ silently no-ops
        // `add()` for a jobId that still has a completed/failed job on record, so
        // keeping history here would permanently block every rebuild after the
        // first one — found via a real re-invalidate-and-refetch check on the perf
        // DB, where a cleared cache never came back.
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
  }
  return _queue;
}

/**
 * Enqueues a background build of a Riser's match-score cache (see
 * lifter-match.service.ts's buildRiserMatchCache). Keyed by riser id, so calling
 * this again for the same Riser while a build is already pending/running is a
 * no-op, not a duplicate job — mirrors escrow-release.queue.ts's keyed-jobId
 * pattern. Fire-and-forget from getLifters()'s cache-miss path; the Riser gets
 * today's live-query result for *this* request regardless.
 */
export async function scheduleLifterMatchCacheBuild(riserId: string): Promise<void> {
  const queue = getLifterMatchCacheQueue();
  await queue.add(
    'build',
    { riserId },
    { jobId: `cache-build-${riserId}` },
  );
}
