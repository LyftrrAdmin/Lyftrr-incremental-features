import type { Response } from 'express';
import Redis from 'ioredis';
import { config } from '../config';
import { getRedisClient } from './redis';

const KEEPALIVE_INTERVAL_MS = 30_000;
const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;

function createSubscriberClient(): Redis {
  return new Redis(config.REDIS_URL, { lazyConnect: false, maxRetriesPerRequest: null });
}

export function initSSE(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}

export function sendSSEEvent(res: Response, event: object): void {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

export async function subscribeSSE(
  userId: string,
  res: Response,
  filter?: (event: Record<string, unknown>) => boolean,
): Promise<() => void> {
  const channel = `events:${userId}`;
  const subscriber = createSubscriberClient();

  let inactivityTimer: ReturnType<typeof setTimeout>;
  let keepaliveInterval: ReturnType<typeof setInterval>;
  let cleaned = false;

  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    clearInterval(keepaliveInterval);
    clearTimeout(inactivityTimer);
    subscriber.unsubscribe(channel).catch(() => {});
    subscriber.quit().catch(() => {});
  }

  function resetInactivityTimer() {
    clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(() => {
      res.end();
      cleanup();
    }, INACTIVITY_TIMEOUT_MS);
  }

  keepaliveInterval = setInterval(() => {
    res.write(': keepalive\n\n');
  }, KEEPALIVE_INTERVAL_MS);

  resetInactivityTimer();

  subscriber.on('message', (_chan: string, message: string) => {
    try {
      const event = JSON.parse(message) as Record<string, unknown>;
      if (filter && !filter(event)) return;
      sendSSEEvent(res, event);
      resetInactivityTimer();
    } catch {
      // malformed message — skip
    }
  });

  await subscriber.subscribe(channel);

  return cleanup;
}

export async function publishSSEEvent(userId: string, event: object): Promise<void> {
  await getRedisClient().publish(`events:${userId}`, JSON.stringify(event));
}
