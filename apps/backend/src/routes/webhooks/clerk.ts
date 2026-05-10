import { Router } from 'express';
import { Webhook } from 'svix';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../db';

export const clerkWebhookRouter = Router();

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

interface ClerkSessionPayload {
  user_id: string;
  user?: ClerkUserPayload;
}

function getPrimaryEmail(data: ClerkUserPayload): string {
  const primary = data.email_addresses.find(e => e.id === data.primary_email_address_id);
  return primary?.email_address ?? data.email_addresses[0]?.email_address ?? '';
}

function getFullName(data: ClerkUserPayload): string {
  return [data.first_name, data.last_name].filter(Boolean).join(' ') || 'New User';
}

clerkWebhookRouter.post('/', async (req, res) => {
  const webhookSecret = process.env['CLERK_WEBHOOK_SECRET'] ?? '';
  const wh = new Webhook(webhookSecret);

  let event: { type: string; data: Record<string, unknown> };
  try {
    event = wh.verify(req.body as Buffer, {
      'svix-id':        req.headers['svix-id'] as string,
      'svix-timestamp': req.headers['svix-timestamp'] as string,
      'svix-signature': req.headers['svix-signature'] as string,
    }) as typeof event;
  } catch {
    res.status(400).json({ error: 'invalid_signature' });
    return;
  }

  try {
    const db = getDb();
    const data = event.data as unknown as ClerkUserPayload;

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
      await db.delete(schema.users).where(eq(schema.users.clerk_id, data.id));
    }

    if (event.type === 'session.created') {
      const sessionData = event.data as unknown as ClerkSessionPayload;
      const clerkUserId = sessionData.user_id;
      const embeddedUser = sessionData.user;

      const [existing] = await db.select().from(schema.users).where(eq(schema.users.clerk_id, clerkUserId)).limit(1);

      if (!existing && embeddedUser) {
        const email = getPrimaryEmail(embeddedUser);
        const name = getFullName(embeddedUser);

        const [newUser] = await db.insert(schema.users).values({
          clerk_id:   clerkUserId,
          email,
          name,
          avatar_url: embeddedUser.image_url ?? null,
          user_type:  'riser',
        })
        .onConflictDoNothing()
        .returning();

        if (newUser) {
          await db.insert(schema.auditLogs).values({
            actor_user_id: newUser.id,
            action:        'USER_CREATED',
            entity_type:   'user',
            entity_id:     newUser.id,
            metadata:      { clerk_id: clerkUserId, email, source: 'session.created' },
          });
        }
      } else if (existing) {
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
  } catch (err) {
    console.error('[clerk-webhook] unhandled error', err);
    res.status(500).json({ error: 'internal_error' });
  }
});
