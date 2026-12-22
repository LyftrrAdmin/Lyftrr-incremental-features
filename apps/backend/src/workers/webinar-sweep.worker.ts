import { Worker } from 'bullmq';
import { sendWebinarFollowups, sendWebinarReminders } from '../services/webinar-reminders.service';
import { getRedisConnection } from './redis-connection';

export function startWebinarSweepWorker(): Worker {
  const worker = new Worker(
    'webinar_sweep',
    async () => {
      const r = await sendWebinarReminders();
      const f = await sendWebinarFollowups();
      if (r.day + r.hour + f > 0) console.log('[webinar-sweep-worker] sent', { ...r, followups: f });
    },
    { connection: getRedisConnection(), concurrency: 1 },
  );
  worker.on('failed', (job, err) => {
    console.error('[webinar-sweep-worker] job failed', { jobId: job?.id, err: err.message });
  });
  return worker;
}
