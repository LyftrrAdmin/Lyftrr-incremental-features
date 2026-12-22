import { Queue } from 'bullmq';
import { config } from '../config';
import { getRedisConnection } from './redis-connection';
import { bestEffort } from './feed-queue-utils';

export interface ContentModerationJobData {
  postId: string;
}

let _queue: Queue<ContentModerationJobData> | null = null;

export function getContentModerationQueue(): Queue<ContentModerationJobData> {
  if (!_queue) {
    _queue = new Queue<ContentModerationJobData>('feed_content_moderation', {
      connection: getRedisConnection(),
      defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5_000 }, removeOnComplete: true, removeOnFail: 50 },
    });
  }
  return _queue;
}

/** No-op unless FEED_MODERATION_ENABLED=true. Never blocks or fails posting. */
export async function enqueueModeration(postId: string): Promise<void> {
  if (!config.FEED_MODERATION_ENABLED) return;
  await bestEffort('content-moderation', () => getContentModerationQueue().add('screen', { postId }, { jobId: `moderate-${postId}` }));
}
