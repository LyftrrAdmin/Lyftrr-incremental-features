import Redis from 'ioredis';
import { config } from '../config';

let client: Redis | null = null;

export function getRedisClient(): Redis {
  if (!client) {
    client = new Redis(config.REDIS_URL, { lazyConnect: false, maxRetriesPerRequest: null });
    client.on('error', (err) => {
      console.error('[redis] client error', err);
    });
  }
  return client;
}

export async function closeRedisClient(): Promise<void> {
  if (client) {
    await client.quit();
    client = null;
  }
}
