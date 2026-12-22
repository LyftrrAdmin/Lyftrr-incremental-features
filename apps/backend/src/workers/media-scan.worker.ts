import { Worker, type Job } from 'bullmq';
import { processMedia } from '../services/media.service';
import { getRedisConnection } from './redis-connection';
import type { MediaScanJobData } from './media-scan.queue';

export function startMediaScanWorker(): Worker<MediaScanJobData> {
  const worker = new Worker<MediaScanJobData>(
    'feed_media_scan',
    async (job: Job<MediaScanJobData>) => {
      const result = await processMedia(job.data.mediaId);
      console.log('[media-scan-worker] processed', { mediaId: job.data.mediaId, result });
    },
    { connection: getRedisConnection(), concurrency: 2 },
  );
  worker.on('failed', (job, err) => {
    console.error('[media-scan-worker] job failed', { jobId: job?.id, err: err.message });
  });
  return worker;
}
