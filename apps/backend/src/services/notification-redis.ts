import Redis from 'ioredis';
import { config } from '../config';
import { parseRedisUrl } from './trajectory-redis';

/** In-app notification SSE (``GET /api/notifications/events``). */
export function notificationChannel(userId: string): string {
  return `notifications:${userId}`;
}

let publisher: Redis | null = null;

export function getNotificationRedisPublisher(): Redis {
  if (!publisher) {
    const o = parseRedisUrl(config.REDIS_URL);
    publisher = new Redis({
      host: o.host,
      port: o.port,
      password: o.password,
      db: o.db ?? 0,
      maxRetriesPerRequest: null,
    });
    publisher.on('error', (err: Error) => {
      console.warn('[notification-redis] publisher error:', err.message);
    });
  }
  return publisher;
}

export async function publishNotification(userId: string, payload: unknown): Promise<void> {
  const r = getNotificationRedisPublisher();
  await r.publish(notificationChannel(userId), JSON.stringify(payload));
}

export function createNotificationSubscriber(): Redis {
  const o = parseRedisUrl(config.REDIS_URL);
  const sub = new Redis({
    host: o.host,
    port: o.port,
    password: o.password,
    db: o.db ?? 0,
    maxRetriesPerRequest: null,
  });
  sub.on('error', (err: Error) => {
    console.warn('[notification-sse] subscriber error:', err.message);
  });
  return sub;
}
