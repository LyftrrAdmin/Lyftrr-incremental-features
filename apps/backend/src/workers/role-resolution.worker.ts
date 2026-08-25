import { Job, Worker } from 'bullmq';
import { resolveAndPersistProfileRoles } from '../services/role-resolution.service';
import { getRedisConnection } from './redis-connection';
import type { RoleResolutionJobData } from './role-resolution.queue';

export function startRoleResolutionWorker(): Worker<RoleResolutionJobData> {
  const worker = new Worker<RoleResolutionJobData>(
    'role_resolution',
    async (job: Job<RoleResolutionJobData>) => {
      const result = await resolveAndPersistProfileRoles(job.data.userId);
      console.log('[role-resolution-worker] resolved', {
        userId: job.data.userId,
        resolved: result !== null,
      });
    },
    { connection: getRedisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    console.error('[role-resolution-worker] job failed', {
      jobId: job?.id,
      userId: job?.data.userId,
      err: err.message,
    });
  });

  return worker;
}
