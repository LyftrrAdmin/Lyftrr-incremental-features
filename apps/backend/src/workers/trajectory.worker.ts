import type { ConnectionOptions } from 'bullmq';
import { Worker } from 'bullmq';
import pino from 'pino';
import { config } from '../config';
import type { TrajectoryJobPayload } from './trajectory.queue';
import {
  processTrajectoryJob,
  recoverStalledTrajectoryJob,
} from '../services/trajectory-job-processor';

// Headroom added on top of TRAJECTORY_JOB_DEADLINE_MS for the worker's own
// lock — the lock must outlive the longest a job is actually allowed to run,
// or BullMQ decides the job stalled mid-processing and re-delivers it while
// the original attempt (correctly, per its own deadline) is still finishing.
const LOCK_DURATION_MARGIN_MS = 30_000;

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
      concurrency: config.TRAJECTORY_WORKER_CONCURRENCY,
      lockDuration: config.TRAJECTORY_JOB_DEADLINE_MS + LOCK_DURATION_MARGIN_MS,
      stalledInterval: 60_000,
    },
  );

  worker.on('failed', (job, err) => {
    log.error({
      event: 'trajectory.job.failed',
      jobId: job?.id,
      err: err instanceof Error ? err.message : String(err),
    });

    // Recovery path for the worker PROCESS itself dying mid-job (crash/OOM/
    // redeploy), not the normal "job code threw" case — see
    // recoverStalledTrajectoryJob's own comment for why this is needed.
    const payload = job?.data as TrajectoryJobPayload | undefined;
    if (payload) {
      void recoverStalledTrajectoryJob(payload, err).catch((recoverErr) => {
        log.error({
          event: 'trajectory.job.recovery_failed',
          jobId: job?.id,
          err: String(recoverErr),
        });
      });
    }
  });

  return worker;
}
