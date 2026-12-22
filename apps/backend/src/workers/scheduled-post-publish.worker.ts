import { Worker, type Job } from 'bullmq';
import { publishDuePost, publishDueScheduledPosts } from '../services/post.service';
import { getRedisConnection } from './redis-connection';
import type { ScheduledPublishJobData } from './scheduled-post-publish.queue';

export function startScheduledPostPublishWorker(): Worker<ScheduledPublishJobData> {
  const worker = new Worker<ScheduledPublishJobData>(
    'feed_scheduled_publish',
    async (job: Job<ScheduledPublishJobData>) => {
      if (job.name === 'publish' && job.data.postId) {
        await publishDuePost(job.data.postId);
        return;
      }
      const published = await publishDueScheduledPosts();
      if (published > 0) console.log('[scheduled-publish-worker] sweep published', { published });
    },
    { connection: getRedisConnection(), concurrency: 1 },
  );
  worker.on('failed', (job, err) => {
    console.error('[scheduled-publish-worker] job failed', { jobId: job?.id, err: err.message });
  });
  return worker;
}
