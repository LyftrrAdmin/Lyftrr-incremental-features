import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { authenticateTrajectoryRequest } from '../middleware/trajectory-auth';
import { getDb } from '../db';
import { devicePushTokens } from '../db/schema';
import { registerDeviceTokenSchema } from '../contracts/notifications';
import { createNotificationSubscriber, notificationChannel } from '../services/notification-redis';
import {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  NotificationNotFoundError,
} from '../services/notification-centre.service';

export const notificationsRouter = Router();

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

function setupSse(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof (res as Response & { flushHeaders?: () => void }).flushHeaders === 'function') {
    (res as Response & { flushHeaders: () => void }).flushHeaders();
  }
}

const SSE_PING_MS = 15_000;

const listQuerySchema = z.object({
  unread: z.enum(['true', 'false']).optional(),
  page:   z.coerce.number().int().min(1).default(1),
  limit:  z.coerce.number().int().min(1).max(100).default(20),
});

// GET /api/notifications — the caller's own notification centre, newest first.
notificationsRouter.get('/', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const queryParse = listQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
    return;
  }
  const { unread, page, limit } = queryParse.data;

  try {
    const result = await listNotifications(ctx.userId, { page, limit, unreadOnly: unread === 'true' });
    res.json(result);
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// PATCH /api/notifications/read-all — marks every unread notification read.
notificationsRouter.patch('/read-all', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  try {
    const marked_count = await markAllNotificationsRead(ctx.userId);
    res.json({ marked_count });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// PATCH /api/notifications/:id/read
notificationsRouter.patch('/:id/read', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_notification_id' });
    return;
  }

  try {
    const result = await markNotificationRead(ctx.userId, idParse.data);
    res.json(result);
  } catch (err) {
    if (err instanceof NotificationNotFoundError) {
      res.status(404).json({ error: 'notification_not_found' });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});

// GET /api/notifications/events — real-time delivery for whatever the caller's
// in-app channel prefs let through (dispatchNotification only publishes when
// the notification was actually written, i.e. inApp is enabled for its category).
notificationsRouter.get('/events', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  setupSse(res);
  const sub = createNotificationSubscriber();
  const channel = notificationChannel(ctx.userId);
  await sub.subscribe(channel);

  const ping = setInterval(() => {
    res.write(': ping\n\n');
  }, SSE_PING_MS);
  const onMessage = (_ch: string, message: string) => {
    res.write(`data: ${message}\n\n`);
  };
  sub.on('message', onMessage);

  req.on('close', () => {
    clearInterval(ping);
    sub.off('message', onMessage);
    sub.unsubscribe(channel).catch(() => {});
    sub.disconnect();
  });
});

// POST /api/notifications/device-tokens — register/refresh a push device token.
// Idempotent upsert-by-token: a token is unique platform-wide, so re-registering
// the same token (app relaunch) just re-points it at the current user.
notificationsRouter.post('/device-tokens', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const bodyParse = registerDeviceTokenSchema.safeParse(req.body ?? {});
  if (!bodyParse.success) {
    res.status(400).json({ error: 'validation_error', issues: bodyParse.error.issues });
    return;
  }
  const { platform, token } = bodyParse.data;

  try {
    const db = getDb();
    await db
      .insert(devicePushTokens)
      .values({ user_id: ctx.userId, platform, token })
      .onConflictDoUpdate({
        target: devicePushTokens.token,
        set: { user_id: ctx.userId, platform, updated_at: new Date() },
      });
    res.status(204).end();
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// DELETE /api/notifications/device-tokens/:token — unregister (e.g. on sign-out).
// Only removes the caller's own token — a token belonging to a different user
// (already reassigned there via the upsert above) is silently left untouched.
notificationsRouter.delete('/device-tokens/:token', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  try {
    const db = getDb();
    await db
      .delete(devicePushTokens)
      .where(and(eq(devicePushTokens.token, req.params.token), eq(devicePushTokens.user_id, ctx.userId)));
    res.status(204).end();
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});
