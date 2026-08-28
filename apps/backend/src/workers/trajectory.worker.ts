import type { ConnectionOptions } from 'bullmq';
import { Worker } from 'bullmq';
import pino from 'pino';
import type { TrajectoryJobPayload } from './trajectory.queue';
import { processTrajectoryJob } from '../services/trajectory-job-processor';

export { getTrajectoryQueue } from './trajectory.queue';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'trajectory-worker' },
});

function getRedisConnection(): ConnectionOptions {
  const redisUrl = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
  try {
    const url = new URL(redisUrl);
    return {
      host: url.hostname,
      port: parseInt(url.port || '6379', 10),
      password: url.password || undefined,
    };
  } catch {
    return { host: 'localhost', port: 6379 };
  }
}

export function startTrajectoryWorker(): Worker<TrajectoryJobPayload> {
  const worker = new Worker<TrajectoryJobPayload>(
    'trajectory_jobs',
    async (job) => {
      const payload = job.data as TrajectoryJobPayload | undefined;
      if (
        payload &&
        typeof payload.kind === 'string' &&
        (payload.kind === 'generate_paths' ||
          payload.kind === 'generate_milestones' ||
          payload.kind === 'refine' ||
          payload.kind === 'refine_preview')
      ) {
        const t0 = Date.now();
        log.info({
          event: 'trajectory.job.processing',
          jobId: job.id,
          userId: payload.userId,
          kind: payload.kind,
        });
        await processTrajectoryJob(payload);
        log.info({
          event: 'trajectory.job.completed',
          jobId: job.id,
          userId: payload.userId,
          durationMs: Date.now() - t0,
        });
        return;
      }

      log.warn({
        event: 'trajectory.job.skipped_legacy_payload',
        jobId: job.id,
        reason: 'expected_trajectory_queue_payload_with_kind',
      });
    },
    {
      connection: getRedisConnection(),
      concurrency: 2,
      lockDuration: 180_000,
      stalledInterval: 60_000,
    },
  );

  worker.on('failed', (job, err) => {
    log.error({
      event: 'trajectory.job.failed',
      jobId: job?.id,
      err: err instanceof Error ? err.message : String(err),
    });
  });

  return worker;
}
