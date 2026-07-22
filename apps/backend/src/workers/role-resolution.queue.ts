import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

export interface RoleResolutionJobData {
  userId: string;
}

const QUEUE_NAME = 'role_resolution';

let _queue: Queue<RoleResolutionJobData> | null = null;

export function getRoleResolutionQueue(): Queue<RoleResolutionJobData> {
  if (!_queue) {
    _queue = new Queue<RoleResolutionJobData>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: 50,
        removeOnFail: 50,
      },
    });
  }
  return _queue;
}

/**
 * Enqueues a retryable role-resolution job — replaces a fire-and-forget
 * `.catch(() => undefined)` call that silently swallowed transient AI-service
 * failures forever (no retry, ever). Keyed by user id, so re-enqueueing for the
 * same user while a resolution is already pending/running is a no-op.
 */
export async function scheduleRoleResolution(userId: string): Promise<void> {
  const queue = getRoleResolutionQueue();
  await queue.add(
    'resolve',
    { userId },
    { jobId: `role-resolution-${userId}` },
  );
}
