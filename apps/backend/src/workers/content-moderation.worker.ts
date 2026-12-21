import { Worker, type Job } from 'bullmq';
import { screenPost } from '../services/moderation.service';
import { getRedisConnection } from './redis-connection';
import type { ContentModerationJobData } from './content-moderation.queue';

export function startContentModerationWorker(): Worker<ContentModerationJobData> {
  const worker = new Worker<ContentModerationJobData>(
    'feed_content_moderation',
    async (job: Job<ContentModerationJobData>) => {
      await screenPost(job.data.postId);
    },
    { connection: getRedisConnection(), concurrency: 2 },
  );
  worker.on('failed', (job, err) => {
    // Moderation failures must never affect posting - log only.
    console.error('[content-moderation-worker] job failed', { jobId: job?.id, err: err.message });
  });
  return worker;
}
