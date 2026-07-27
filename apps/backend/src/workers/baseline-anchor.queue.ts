import { Queue, QueueEvents } from 'bullmq';
import { getRedisConnection } from './redis-connection';

export interface GenerateAnchorsJobData {
  skillKey: string;
  domainTrack: string;
  roleProficiencyTarget: string;
}

export interface BarsAnchor {
  level: number;
  statement: string;
}

export interface BarsLadder {
  skillKey: string;
  skillLabel: string;
  domainTrack: string;
  roleProficiencyTarget: string;
  anchors: BarsAnchor[];
  sourceUrls: string[];
  cached: boolean;
  fallbackUsed: boolean;
  rephrased: boolean;
}

const QUEUE_NAME = 'baseline_generate_anchors';

let _queue: Queue<GenerateAnchorsJobData, BarsLadder | null> | null = null;
let _queueEvents: QueueEvents | null = null;

export function getBaselineAnchorQueue(): Queue<
  GenerateAnchorsJobData,
  BarsLadder | null
> {
  if (!_queue) {
    _queue = new Queue<GenerateAnchorsJobData, BarsLadder | null>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
  }
  return _queue;
}

function getBaselineAnchorQueueEvents(): QueueEvents {
  if (!_queueEvents) {
    _queueEvents = new QueueEvents(QUEUE_NAME, {
      connection: getRedisConnection(),
    });
  }
  return _queueEvents;
}

/**
 * Enqueues a generate-anchors call and waits for it to finish. This is a
 * concurrency *gate*, not a background job: the worker's `concurrency` setting
 * is Redis-backed, so it caps simultaneous LLM calls across every backend
 * instance (unlike an in-process limiter, which would only cap per-instance).
 * Most calls resolve near-instantly since the AI service caches ladders per
 * (skill, domain) — this only meaningfully throttles concurrent cache misses.
 */
export async function generateAnchorsThroughQueue(
  data: GenerateAnchorsJobData,
  timeoutMs = 50_000,
): Promise<BarsLadder | null> {
  const queue = getBaselineAnchorQueue();
  const job = await queue.add('generate', data);
  try {
    return await job.waitUntilFinished(
      getBaselineAnchorQueueEvents(),
      timeoutMs,
    );
  } catch (err) {
    console.warn('[baseline-anchor-queue] job did not complete', {
      skillKey: data.skillKey,
      domainTrack: data.domainTrack,
      err: String(err),
    });
    return null;
  }
}
