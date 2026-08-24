import type { ConnectionOptions } from 'bullmq';

/**
 * Shared BullMQ Redis connection config, derived from REDIS_URL. Falls back to
 * localhost:6379 if the URL is unset or unparseable. Used by both the queue
 * (producer) and worker (consumer) so their connection settings never drift.
 *
 * maxRetriesPerRequest: null is BullMQ's documented requirement for any
 * connection used by a Worker — without it, the blocking commands Workers rely
 * on to pick up jobs can silently stall under a Redis blip instead of failing
 * and reconnecting cleanly. Harmless for Queue (producer) connections too.
 */
export function getRedisConnection(): ConnectionOptions {
  const redisUrl = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
  try {
    const url = new URL(redisUrl);
    return {
      host: url.hostname,
      port: parseInt(url.port || '6379', 10),
      password: url.password || undefined,
      maxRetriesPerRequest: null,
    };
  } catch {
    return { host: 'localhost', port: 6379, maxRetriesPerRequest: null };
  }
}
