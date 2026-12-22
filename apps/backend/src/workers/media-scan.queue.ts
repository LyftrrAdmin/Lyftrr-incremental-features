import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';
import { bestEffort } from './feed-queue-utils';

export interface MediaScanJobData {
  mediaId: string;
}

let _queue: Queue<MediaScanJobData> | null = null;

export function getMediaScanQueue(): Queue<MediaScanJobData> {
  if (!_queue) {
    _queue = new Queue<MediaScanJobData>('feed_media_scan', {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: 50,
      },
    });
  }
  return _queue;
}

export async function scheduleMediaScan(mediaId: string): Promise<void> {
  await bestEffort('media-scan', () => getMediaScanQueue().add('scan', { mediaId }, { jobId: `media-scan-${mediaId}` }));
}
