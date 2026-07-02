import type { ConnectionOptions } from 'bullmq';

/**
 * Shared BullMQ Redis connection config, derived from REDIS_URL. Falls back to
 * localhost:6379 if the URL is unset or unparseable. Used by both the queue
 * (producer) and worker (consumer) so their connection settings never drift.
 */
export function getRedisConnection(): ConnectionOptions {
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
