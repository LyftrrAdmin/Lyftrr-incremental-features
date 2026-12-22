import { Queue } from 'bullmq';
import { config } from '../config';
import { getRedisConnection } from './redis-connection';

const QUEUE_NAME = 'webinar_sweep';
const SWEEP_JOB_ID = 'webinar-reminder-sweep';

let _queue: Queue | null = null;

export function getWebinarSweepQueue(): Queue {
  if (!_queue) {
    _queue = new Queue(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 10_000 }, removeOnComplete: true, removeOnFail: 50 },
    });
  }
  return _queue;
}

/** Idempotent - call on every worker start. Reminders and follow-ups are driven by the database, so a Redis restart loses nothing. */
export async function scheduleWebinarSweep(): Promise<void> {
  await getWebinarSweepQueue().add('sweep', {}, { jobId: SWEEP_JOB_ID, repeat: { every: config.WEBINAR_SWEEP_SECONDS * 1000 } });
}
