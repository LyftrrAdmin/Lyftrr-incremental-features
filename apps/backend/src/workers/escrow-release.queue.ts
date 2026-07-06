import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

export interface EscrowReleaseJobData {
  sessionPaymentId: string;
}

const QUEUE_NAME = 'escrow_release';
const ESCROW_DELAY_MS = 48 * 60 * 60 * 1000; // 48 hours

let _queue: Queue<EscrowReleaseJobData> | null = null;

export function getEscrowReleaseQueue(): Queue<EscrowReleaseJobData> {
  if (!_queue) {
    _queue = new Queue<EscrowReleaseJobData>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 100,
        removeOnFail: 50,
      },
    });
  }
  return _queue;
}

/** Schedule an escrow release job. Returns the BullMQ job ID. */
export async function scheduleEscrowRelease(sessionPaymentId: string): Promise<string> {
  const queue = getEscrowReleaseQueue();
  // BullMQ rejects custom job IDs containing ':' (its Redis key separator), so
  // use '-' — the id is stored verbatim in bullmq_job_id and cancelled by lookup.
  const jobId = `escrow-${sessionPaymentId}`;
  const job = await queue.add(
    'release',
    { sessionPaymentId },
    { jobId, delay: ESCROW_DELAY_MS },
  );
  return job.id ?? jobId;
}

/** Cancel a pending escrow release job (called when a dispute is raised). */
export async function cancelEscrowRelease(jobId: string): Promise<void> {
  const queue = getEscrowReleaseQueue();
  const job = await queue.getJob(jobId);
  if (job) {
    await job.remove();
  }
}
