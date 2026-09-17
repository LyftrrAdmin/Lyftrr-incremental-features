import { Queue } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import pino from 'pino';
import type { TrajectorySnapshotV1 } from '../services/trajectory-snapshot';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'trajectory-queue' },
});

export type TrajectoryRefinementRequestPayload = {
  freeTextRequest?: string;
  timelineMonths?: number;
  weeklyHours?: number;
  stages?: Array<{ id: string; name: string }>;
  skillPriorities?: Array<{ skill: string; priority: 'priority' | 'normal' }>;
  resetToOriginal?: boolean;
};

export interface TrajectoryJobPayload {
  userId: string;
  publicJobId: string;
  generationUuid: string;
  trajectoryId: string;
  kind: 'generate_paths' | 'generate_milestones' | 'refine' | 'refine_preview';
  correlationId?: string;
  pathOptionId?: string;
  /** Internal model-picker override (e.g. "oss-120b", "gemini-3.5-flash") —
   * forwarded to the AI service for this job only. Omitted/undefined uses the
   * AI service's default configured model; unrelated to normal generation. */
  model?: string;
  /** Present for ``kind: 'refine'`` / ``'refine_preview'`` — state captured before enqueue for merge + reset. */
  preRefineSnapshot?: TrajectorySnapshotV1;
  refinementRequest?: TrajectoryRefinementRequestPayload;
  /** Present for ``kind: 'refine_preview'`` — id of the row this job writes
   * its result into (same value as `publicJobId`, generated once at enqueue). */
  previewId?: string;
  /** ``kind: 'generate_paths'`` only. When true, the worker doesn't stop at
   * "paths ready" — it pre-acknowledges this generation's reality check (so
   * it never displays) and immediately selects the best path, chaining
   * straight into a `generate_milestones` job. Used when a user just adopted
   * a Reality Check's "Nearer Goal, Faster" suggestion: that goal was ALREADY
   * vetted by the reality check they just acted on, so re-showing one for it
   * (or making them pick again from path cards) would be redundant/looping. */
  autoSelectBestPath?: boolean;
  profileSnapshot: {
    current_role: string;
    target_role: string;
    years_experience: number;
    skills: string[];
    industry: string;
    career_ambition?: string;
    target_timeline?: string;
    professional_function?: string;
    movement_type?: string;
    salary_dip_comfort?: string;
    resolved_current_level_id?: string | null;
    resolved_target_level_id?: string | null;
    role_resolution_input_hash?: string | null;
  };
}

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

let trajectoryQueue: Queue<TrajectoryJobPayload> | null = null;

export function getTrajectoryQueue(): Queue<TrajectoryJobPayload> {
  if (!trajectoryQueue) {
    trajectoryQueue = new Queue<TrajectoryJobPayload>('trajectory_jobs', {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: 100,
        removeOnFail: 50,
      },
    });
  }
  return trajectoryQueue;
}

export async function enqueueTrajectoryJob(
  data: TrajectoryJobPayload,
  bullMqJobId: string,
): Promise<void> {
  const queue = getTrajectoryQueue();
  await queue.add('trajectory', data, {
    jobId: bullMqJobId,
    attempts: 1,
  });
  log.info({
    event: 'trajectory.job.enqueued',
    jobId: data.publicJobId,
    userId: data.userId,
    kind: data.kind,
  });
}

/** Best-effort removal of queued trajectory work after a QA user reset. */
export async function cancelPendingTrajectoryJobsForUser(
  userId: string,
): Promise<void> {
  try {
    const queue = getTrajectoryQueue();
    const jobs = await queue.getJobs(['waiting', 'delayed', 'active']);
    await Promise.all(
      jobs
        .filter((job) => job.data?.userId === userId)
        .map((job) => job.remove()),
    );
  } catch (err) {
    console.warn(
      '[trajectory-queue] failed to cancel jobs for user reset',
      err,
    );
  }
}
