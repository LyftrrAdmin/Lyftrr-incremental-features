import { Queue } from 'bullmq';
import { config } from '../config';
import { getRedisConnection } from './redis-connection';
import { bestEffort } from './feed-queue-utils';

export interface ScheduledPublishJobData {
  postId?: string;
}

const QUEUE_NAME = 'feed_scheduled_publish';
const SWEEP_JOB_ID = 'feed-scheduled-publish-sweep';

let _queue: Queue<ScheduledPublishJobData> | null = null;

export function getScheduledPublishQueue(): Queue<ScheduledPublishJobData> {
  if (!_queue) {
    _queue = new Queue<ScheduledPublishJobData>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: true,
        removeOnFail: 50,
      },
    });
  }
  return _queue;
}

/**
 * Delayed job that publishes `postId` at `runAt`. Replaces any earlier job for the same post.
 * Redis Basic does not persist, so the repeatable sweep below is what actually guarantees delivery.
 */
export async function schedulePostPublish(postId: string, runAt: Date): Promise<void> {
  await bestEffort('scheduled-publish', async () => {
    const queue = getScheduledPublishQueue();
    const jobId = `feed-publish-${postId}`;
    const existing = await queue.getJob(jobId);
    if (existing) await existing.remove().catch(() => undefined);
    await queue.add('publish', { postId }, { jobId, delay: Math.max(0, runAt.getTime() - Date.now()) });
  });
}

export async function cancelPostPublish(postId: string): Promise<void> {
  await bestEffort('scheduled-publish-cancel', async () => {
    const existing = await getScheduledPublishQueue().getJob(`feed-publish-${postId}`);
    if (existing) await existing.remove().catch(() => undefined);
  });
}

/** Idempotent - call on every worker start. */
export async function scheduleScheduledPostSweep(): Promise<void> {
  await getScheduledPublishQueue().add(
    'sweep',
    {},
    { jobId: SWEEP_JOB_ID, repeat: { every: config.FEED_SCHEDULE_SWEEP_SECONDS * 1000 } },
  );
}
