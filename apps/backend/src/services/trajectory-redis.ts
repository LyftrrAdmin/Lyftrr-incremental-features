import Redis from 'ioredis';
import { config } from '../config';
import type { TrajectoryGenerationSse, TrajectoryUpdatesSse } from '../contracts/trajectory';

export function parseRedisUrl(url: string): {
  host: string;
  port: number;
  password?: string;
  db?: number;
} {
  try {
    const u = new URL(url);
    const dbPath = u.pathname.replace(/^\//, '');
    const db = dbPath ? parseInt(dbPath, 10) : 0;
    return {
      host: u.hostname,
      port: parseInt(u.port || '6379', 10),
      password: u.password || undefined,
      db: Number.isNaN(db) ? 0 : db,
    };
  } catch {
    return { host: 'localhost', port: 6379, db: 0 };
  }
}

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
      host: o.host,
      port: o.port,
      password: o.password,
      db: o.db ?? 0,
      maxRetriesPerRequest: null,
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
  return new Redis({
    host: o.host,
    port: o.port,
    password: o.password,
    db: o.db ?? 0,
    maxRetriesPerRequest: null,
  });
}
