import { Router } from 'express';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { Webhook } from 'svix';
import { getDb, schema } from '../../db';
import { incomingRequestCorrelationId } from '../../lib/correlation-id';

export const clerkWebhookRouter = Router();

const webhookLog = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'clerk-webhook' },
});

interface ClerkEmailAddress {
  id: string;
  email_address: string;
}

interface ClerkUserPayload {
  id: string;
  email_addresses: ClerkEmailAddress[];
  primary_email_address_id: string;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
}

function getPrimaryEmail(data: ClerkUserPayload): string {
  const primary = data.email_addresses.find(e => e.id === data.primary_email_address_id);
  return primary?.email_address ?? data.email_addresses[0]?.email_address ?? '';
}

function getFullName(data: ClerkUserPayload): string {
  return [data.first_name, data.last_name].filter(Boolean).join(' ') || 'New User';
}

clerkWebhookRouter.post('/', async (req, res) => {
  const correlationId =
    incomingRequestCorrelationId(req.headers) ??
    (typeof req.headers['svix-id'] === 'string' ? req.headers['svix-id'] : undefined);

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

  const db = getDb();
  const data = event.data as unknown as ClerkUserPayload;

  webhookLog.info({
    event: 'webhook.clerk.verified',
    clerkEventType: event.type,
    correlationId,
  });

  if (event.type === 'user.created') {
    const email = getPrimaryEmail(data);
    const name = getFullName(data);

    const [newUser] = await db.insert(schema.users).values({
      clerk_id:   data.id,
      email,
      name,
      avatar_url: data.image_url ?? null,
      user_type:  'riser',
    })
    .onConflictDoNothing()
    .returning();

    if (newUser) {
      webhookLog.info({
        event: 'webhook.clerk.user_created',
        correlationId,
        clerkUserId: data.id,
        internalUserId: newUser.id,
      });
      await db.insert(schema.auditLogs).values({
        actor_user_id: newUser.id,
        action:        'USER_CREATED',
        entity_type:   'user',
        entity_id:     newUser.id,
        metadata:      { clerk_id: data.id, email },
      });
    }
  }

  if (event.type === 'user.updated') {
    const email = getPrimaryEmail(data);
    const name = getFullName(data);

    webhookLog.info({
      event: 'webhook.clerk.user_updated',
      correlationId,
      clerkUserId: data.id,
    });

    await db.update(schema.users)
      .set({
        email,
        name,
        avatar_url:  data.image_url ?? null,
        updated_at:  new Date(),
      })
      .where(eq(schema.users.clerk_id, data.id));
  }

  if (event.type === 'user.deleted') {
    webhookLog.info({
      event: 'webhook.clerk.user_deleted',
      correlationId,
      clerkUserId: data.id,
    });
    await db.delete(schema.users).where(eq(schema.users.clerk_id, data.id));
  }

  if (event.type === 'session.created') {
    webhookLog.info({
      event: 'webhook.clerk.session_created',
      correlationId,
    });
    const clerkUserId = (event.data as Record<string, unknown>)['user_id'] as string;
    const [existing] = await db.select().from(schema.users).where(eq(schema.users.clerk_id, clerkUserId)).limit(1);
    if (existing) {
      await db.insert(schema.auditLogs).values({
        actor_user_id: existing.id,
        action:        'SIGN_IN',
        entity_type:   'user',
        entity_id:     existing.id,
        metadata:      { clerk_id: existing.clerk_id },
      });
    }
  }

  res.json({ received: true });
});
