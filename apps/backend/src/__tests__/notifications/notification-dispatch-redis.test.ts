import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseRedisUrl } from '../../lib/redis-url';

const publishNotification = vi.fn();
const queueAdd = vi.fn();
const returning = vi.fn();

vi.mock('../../db', () => ({
  getDb: () => ({ insert: () => ({ values: () => ({ returning }) }) }),
}));
vi.mock('../../services/user-settings.service', () => ({
  shouldDeliverNotification: vi.fn().mockResolvedValue(true),
}));
vi.mock('../../services/notification-redis', () => ({
  publishNotification: (...args: unknown[]) => publishNotification(...args),
}));
vi.mock('../../workers/notification-dispatch.queue', () => ({
  getNotificationDispatchQueue: () => ({ add: (...args: unknown[]) => queueAdd(...args) }),
}));

// vi.mock calls are hoisted above imports, so this gets the mocked dependencies.
import { dispatchNotification } from '../../services/notification-dispatch.service';

const input = {
  userId: 'u1',
  type: 'peer_message_received' as const,
  payload: { message: 'New message from A.' },
};

describe('dispatchNotification when Redis is unavailable', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    returning.mockResolvedValue([
      { id: 'n1', type: input.type, category: 'communityActivity', payload: input.payload, created_at: new Date() },
    ]);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    publishNotification.mockReset();
    queueAdd.mockReset();
  });

  it('still resolves when publish and enqueue never settle', async () => {
    publishNotification.mockReturnValue(new Promise(() => {}));
    queueAdd.mockReturnValue(new Promise(() => {}));

    let done = false;
    const p = dispatchNotification(input).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(2_900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(3_200);
    await p;
    expect(done).toBe(true);
    expect(returning).toHaveBeenCalled(); // in-app row still written
    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  it('swallows Redis errors instead of failing the caller', async () => {
    publishNotification.mockRejectedValue(new Error('ECONNREFUSED'));
    queueAdd.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(dispatchNotification(input)).resolves.toBeUndefined();
  });

  it('does not wait or warn when Redis is healthy', async () => {
    publishNotification.mockResolvedValue(1);
    queueAdd.mockResolvedValue({ id: 'j1' });
    await expect(dispatchNotification(input)).resolves.toBeUndefined();
    expect(queueAdd).toHaveBeenCalledWith('dispatch', expect.objectContaining({ userId: 'u1' }));
    expect(console.warn).not.toHaveBeenCalled();
  });
});

describe('parseRedisUrl', () => {
  it('keeps host, port, password and db', () => {
    expect(parseRedisUrl('redis://:pw@red-abc:6380/2')).toEqual({
      host: 'red-abc', port: 6380, username: undefined, password: 'pw', db: 2,
    });
  });

  it('keeps the ACL username and enables TLS for rediss://', () => {
    const o = parseRedisUrl('rediss://red-abc:p%40ss@example.render.com:6379');
    expect(o).toMatchObject({ host: 'example.render.com', username: 'red-abc', password: 'p@ss', db: 0, tls: {} });
  });

  it('has no TLS for plain redis:// and falls back to localhost when unparseable', () => {
    expect(parseRedisUrl('redis://red-abc:6379')).not.toHaveProperty('tls');
    expect(parseRedisUrl('not a url')).toEqual({ host: 'localhost', port: 6379, db: 0 });
  });
});
