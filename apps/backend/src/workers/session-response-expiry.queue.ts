import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

const QUEUE_NAME = 'session_response_expiry_sweep';
const SWEEP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
// Fixed job id + name — re-adding on every server start with identical repeat
// options is a no-op to BullMQ, not a duplicate schedule.
const REPEATABLE_JOB_ID = 'session-response-expiry-sweep';

let _queue: Queue | null = null;

export function getSessionResponseExpiryQueue(): Queue {
  if (!_queue) {
    _queue = new Queue(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 20,
        removeOnFail: 20,
      },
    });
  }
  return _queue;
}

/** Idempotent — call on every server start. */
export async function scheduleSessionResponseExpirySweep(): Promise<void> {
  const queue = getSessionResponseExpiryQueue();
  await queue.add(
    'sweep',
    {},
    { jobId: REPEATABLE_JOB_ID, repeat: { every: SWEEP_INTERVAL_MS } },
  );
}
