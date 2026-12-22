import type { ConnectionOptions } from 'bullmq';
import { parseRedisUrl } from '../lib/redis-url';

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
  // Same parsing as the pub/sub clients, so username, TLS (rediss://) and the
  // db index from the URL are all honoured. (The db index was previously ignored here.)
  const redisUrl = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
  return { ...parseRedisUrl(redisUrl), maxRetriesPerRequest: null };
}
