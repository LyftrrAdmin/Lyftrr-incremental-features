import { Router } from 'express';
import { Webhook } from 'svix';
import { randomUUID } from 'crypto';
import { getDb } from '../../db';
import { auditLogs } from '../../db/schema';

const EVENT_ACTION_MAP: Record<string, 'SIGN_IN' | 'SIGN_OUT' | 'SIGN_UP' | 'TOKEN_REFRESH'> = {
  'session.created': 'SIGN_IN',
  'session.ended': 'SIGN_OUT',
  'user.created': 'SIGN_UP',
  'session.token_refreshed': 'TOKEN_REFRESH',
};

export const clerkWebhookRouter = Router();

clerkWebhookRouter.post('/', async (req, res) => {
  const webhookSecret = process.env['CLERK_WEBHOOK_SECRET'] ?? '';
  const wh = new Webhook(webhookSecret);

  let event: { type: string; data: Record<string, unknown> };
  try {
    event = wh.verify(req.body as Buffer, {
      'svix-id': req.headers['svix-id'] as string,
      'svix-timestamp': req.headers['svix-timestamp'] as string,
      'svix-signature': req.headers['svix-signature'] as string,
    }) as typeof event;
  } catch {
    res.status(400).json({ error: 'invalid_signature' });
    return;
  }

  const action = EVENT_ACTION_MAP[event.type];
  if (action) {
    const data = event.data;
    const clerkUserId = (data['user_id'] ?? data['id']) as string | undefined;
    await getDb().insert(auditLogs).values({
      action,
      entity_type: event.type.startsWith('session.') ? 'clerk_session' : 'clerk_user',
      entity_id: randomUUID(),
      metadata: { event_type: event.type, clerk_id: clerkUserId ?? null },
    });
  }

  res.json({ received: true });
});
