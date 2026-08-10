import { Worker } from 'bullmq';
import { runSessionResponseExpirySweep } from '../services/sessions.service';
import { getRedisConnection } from './redis-connection';

export function startSessionResponseExpiryWorker(): Worker {
  const worker = new Worker(
    'session_response_expiry_sweep',
    async () => {
      const result = await runSessionResponseExpirySweep();
      console.log('[session-response-expiry-worker] swept', result);
    },
    { connection: getRedisConnection(), concurrency: 1 },
  );

  worker.on('failed', (job, err) => {
    console.error('[session-response-expiry-worker] job failed', { jobId: job?.id, err: err.message });
  });

  return worker;
}
