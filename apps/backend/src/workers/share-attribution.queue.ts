import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';
import { bestEffort } from './feed-queue-utils';

export interface ShareVisitJobData {
  postId: string;
  refCode: string;
  visitorHash: string;
}

let _queue: Queue<ShareVisitJobData> | null = null;

export function getShareAttributionQueue(): Queue<ShareVisitJobData> {
  if (!_queue) {
    _queue = new Queue<ShareVisitJobData>('feed_share_attribution', {
      connection: getRedisConnection(),
      defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 5_000 }, removeOnComplete: true, removeOnFail: 50 },
    });
  }
  return _queue;
}

export async function enqueueShareVisit(data: ShareVisitJobData): Promise<void> {
  await bestEffort('share-visit', () => getShareAttributionQueue().add('visit', data));
}
