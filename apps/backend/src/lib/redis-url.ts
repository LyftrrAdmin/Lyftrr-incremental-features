/**
 * REDIS_URL → ioredis connection options. Keeps the ACL username and turns on
 * TLS for `rediss://` (managed Redis such as Render Key Value or Upstash may
 * need both). Dropping them leaves the client unable to connect, and with
 * `maxRetriesPerRequest: null` (which our clients use) its commands then wait
 * forever instead of failing. Falls back to localhost:6379 if unparseable.
 */
export function parseRedisUrl(url: string): {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db: number;
  tls?: Record<string, never>;
} {
  try {
    const u = new URL(url);
    const dbPath = u.pathname.replace(/^\//, '');
    const db = dbPath ? parseInt(dbPath, 10) : 0;
    return {
      host: u.hostname,
      port: parseInt(u.port || '6379', 10),
      username: u.username ? decodeURIComponent(u.username) : undefined,
      password: u.password ? decodeURIComponent(u.password) : undefined,
      db: Number.isNaN(db) ? 0 : db,
      ...(u.protocol === 'rediss:' ? { tls: {} } : {}),
    };
  } catch {
    return { host: 'localhost', port: 6379, db: 0 };
  }
}
