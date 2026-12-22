import Redis from 'ioredis';
import { config } from '../config';
import type { TrajectoryGenerationSse, TrajectoryUpdatesSse } from '../contracts/trajectory';
import { parseRedisUrl } from '../lib/redis-url';

// Re-exported for existing importers (notification-redis.ts).
export { parseRedisUrl };

/** Generation SSE (``GET /api/trajectory/events``) — doc: ``trajectory:events:{userId}``. */
export function trajectoryGenChannel(userId: string): string {
  return `trajectory:events:${userId}`;
}

/** Live updates SSE (``GET /api/trajectory/updates``). */
export function trajectoryUpdChannel(userId: string): string {
  return `trajectory:updates:${userId}`;
}

let publisher: Redis | null = null;

export function getTrajectoryRedisPublisher(): Redis {
  if (!publisher) {
    const o = parseRedisUrl(config.REDIS_URL);
    publisher = new Redis({
      ...o,
      maxRetriesPerRequest: null,
    });
    // ioredis emits 'error' events; without a listener Node treats them as
    // unhandled and crashes the process. Log instead.
    publisher.on('error', (err: Error) => {
      console.warn('[trajectory-redis] publisher error:', err.message);
    });
  }
  return publisher;
}

export async function publishTrajectoryGen(
  userId: string,
  payload: TrajectoryGenerationSse
): Promise<void> {
  const r = getTrajectoryRedisPublisher();
  await r.publish(trajectoryGenChannel(userId), JSON.stringify(payload));
}

export async function publishTrajectoryUpd(
  userId: string,
  payload: TrajectoryUpdatesSse
): Promise<void> {
  const r = getTrajectoryRedisPublisher();
  await r.publish(trajectoryUpdChannel(userId), JSON.stringify(payload));
}

export function createTrajectoryGenSubscriber(): Redis {
  const o = parseRedisUrl(config.REDIS_URL);
  const sub = new Redis({
    ...o,
    maxRetriesPerRequest: null,
  });
  // SSE subscribers are disconnected when the client closes the stream, which
  // makes ioredis emit a benign "Connection is closed." error. Without an
  // 'error' listener Node treats it as unhandled and crashes the process —
  // so attach one to swallow/log it.
  sub.on('error', (err: Error) => {
    console.warn('[trajectory-sse] subscriber error:', err.message);
  });
  return sub;
}
