import { Queue, Worker } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';

export interface TrajectoryJobData {
  userId: string;
  profileSnapshot: {
    current_role: string;
    target_role: string;
    years_experience: number;
    skills: string[];
    industry: string;
    career_ambition?: string;
    target_timeline?: string;
  };
}

export interface TrajectoryJobResult {
  status: 'queued' | 'processing' | 'completed' | 'failed';
  jobId: string;
}

let trajectoryQueue: Queue<TrajectoryJobData> | null = null;

function getRedisConnection(): ConnectionOptions {
  const redisUrl = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
  // BullMQ expects host/port or lazyConnect — parse from URL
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

export function getTrajectoryQueue(): Queue<TrajectoryJobData> {
  if (!trajectoryQueue) {
    trajectoryQueue = new Queue<TrajectoryJobData>('trajectory_jobs', {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
        removeOnFail: 50,
      },
    });
  }
  return trajectoryQueue;
}

export async function enqueueTrajectoryJob(data: TrajectoryJobData): Promise<string> {
  const queue = getTrajectoryQueue();
  const job = await queue.add('generate-trajectory', data, {
    jobId: `trajectory:${data.userId}:${Date.now()}`,
  });
  return job.id ?? `trajectory:${data.userId}`;
}

// The worker processes trajectory_jobs from the queue.
// Sprint 2: stub that marks the job complete immediately.
// Sprint 7: replace processJob body with Vertex AI Gemini 2.5 Pro call.
export function startTrajectoryWorker(): Worker<TrajectoryJobData> {
  const worker = new Worker<TrajectoryJobData>(
    'trajectory_jobs',
    async (job) => {
      console.log(`[trajectory-worker] processing job ${job.id} for user ${job.data.userId}`);

      // TODO Sprint 7: replace with actual AI generation
      // 1. Check Redis semantic cache keyed by profile hash
      // 2. On miss: embed profile via text-embedding-004
      // 3. HNSW search on trajectory_embeddings table
      // 4. Construct RAG prompt + call Gemini 2.5 Pro
      // 5. Parse 3-4 path options, write to trajectory_path_options
      // 6. Cache result in Redis TTL 7d
      // 7. Publish TRAJECTORY_READY event

      console.log(`[trajectory-worker] job ${job.id} completed (stub)`);
      return { status: 'completed', jobId: job.id ?? '' };
    },
    {
      connection: getRedisConnection(),
      concurrency: 2,
    }
  );

  worker.on('failed', (job, err) => {
    console.error(`[trajectory-worker] job ${job?.id} failed`, err);
  });

  return worker;
}
