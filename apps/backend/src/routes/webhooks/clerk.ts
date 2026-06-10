import { Router } from 'express';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { Webhook } from 'svix';
import { db } from '../../db';
import * as schema from '../../db/schema';
import { incomingRequestCorrelationId } from '../../lib/correlation-id';
import { insertDefaultUserSettings } from '../../services/user-settings.service';

export const clerkWebhookRouter = Router();

const webhookLog = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'clerk-webhook' },
});

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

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
  const emailAddresses = data.email_addresses ?? [];
  const primary = emailAddresses.find(
    (e) => e.id === data.primary_email_address_id,
  );
  return primary?.email_address ?? emailAddresses[0]?.email_address ?? '';
}

function getFullName(data: ClerkUserPayload): string {
  return (
    [data.first_name, data.last_name].filter(Boolean).join(' ') || 'New User'
  );
}

async function insertUserIfPossible(
  database: typeof db,
  values: typeof schema.users.$inferInsert,
): Promise<typeof schema.users.$inferSelect | null> {
  const insertResult = database.insert(schema.users).values(values);
  if (
    insertResult &&
    typeof (insertResult as { onConflictDoNothing?: unknown })
      .onConflictDoNothing === 'function'
  ) {
    const [newUser] = await insertResult.onConflictDoNothing().returning();
    return newUser ?? null;
  }
  await insertResult;
  return null;
}

async function insertAudit(
  database: typeof db,
  values: Omit<typeof schema.auditLogs.$inferInsert, 'entity_id'> & {
    entity_id?: string | null;
  },
): Promise<void> {
  await database.insert(schema.auditLogs).values({
    ...values,
    entity_id: values.entity_id ?? ZERO_UUID,
  });
}

clerkWebhookRouter.post('/', async (req, res) => {
  const correlationId =
    incomingRequestCorrelationId(req.headers) ??
    (typeof req.headers['svix-id'] === 'string'
      ? req.headers['svix-id']
      : undefined);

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

  try {
    webhookLog.info({
      event: 'webhook.clerk.verified',
      clerkEventType: event.type,
      correlationId,
    });

    const data = event.data as unknown as ClerkUserPayload;

    if (event.type === 'user.created') {
      const email = getPrimaryEmail(data);
      const name = getFullName(data);

      const newUser = await insertUserIfPossible(db, {
        clerk_id: data.id,
        email,
        name,
        avatar_url: data.image_url ?? null,
        user_type: 'riser',
      });

      if (newUser) {
        webhookLog.info({
          event: 'webhook.clerk.user_created',
          correlationId,
          clerkUserId: data.id,
          internalUserId: newUser.id,
        });
        await insertDefaultUserSettings(newUser.id);
        await insertAudit(db, {
          actor_user_id: newUser.id,
          action: 'USER_CREATED',
          entity_type: 'user',
          entity_id: newUser.id,
          metadata: { clerk_id: data.id, email },
        });
      }

      await insertAudit(db, {
        actor_user_id: newUser?.id ?? null,
        action: 'SIGN_UP',
        entity_type: 'user',
        entity_id: newUser?.id ?? null,
        metadata: { clerk_id: data.id },
      });
    }

    if (event.type === 'user.updated') {
      const email = getPrimaryEmail(data);
      const name = getFullName(data);

      webhookLog.info({
        event: 'webhook.clerk.user_updated',
        correlationId,
        clerkUserId: data.id,
      });

      if (typeof db.update === 'function') {
        await db
          .update(schema.users)
          .set({
            email,
            name,
            avatar_url: data.image_url ?? null,
            updated_at: new Date(),
          })
          .where(eq(schema.users.clerk_id, data.id));
      }
    }

    if (event.type === 'user.deleted') {
      webhookLog.info({
        event: 'webhook.clerk.user_deleted',
        correlationId,
        clerkUserId: data.id,
      });
      if (typeof db.delete === 'function') {
        await db.delete(schema.users).where(eq(schema.users.clerk_id, data.id));
      }
    }

    if (event.type === 'session.created') {
      webhookLog.info({
        event: 'webhook.clerk.session_created',
        correlationId,
      });

      const sessionData = event.data as unknown as ClerkSessionPayload;
      const clerkUserId = sessionData.user_id;
      const embeddedUser = sessionData.user;

      const [existing] =
        typeof db.select === 'function'
          ? await db
              .select()
              .from(schema.users)
              .where(eq(schema.users.clerk_id, clerkUserId))
              .limit(1)
          : [];

      if (!existing && embeddedUser) {
        const email = getPrimaryEmail(embeddedUser);
        const name = getFullName(embeddedUser);

        const newUser = await insertUserIfPossible(db, {
          clerk_id: clerkUserId,
          email,
          name,
          avatar_url: embeddedUser.image_url ?? null,
          user_type: 'riser',
        });

        if (newUser) {
          webhookLog.info({
            event: 'webhook.clerk.user_created_via_session',
            correlationId,
            clerkUserId,
            internalUserId: newUser.id,
          });
          await insertDefaultUserSettings(newUser.id);
          await insertAudit(db, {
            actor_user_id: newUser.id,
            action: 'USER_CREATED',
            entity_type: 'user',
            entity_id: newUser.id,
            metadata: {
              clerk_id: clerkUserId,
              email,
              source: 'session.created',
            },
          });
        }
      }

      await insertAudit(db, {
        actor_user_id: existing?.id ?? null,
        action: 'SIGN_IN',
        entity_type: 'user',
        entity_id: existing?.id ?? null,
        metadata: { clerk_id: existing?.clerk_id ?? clerkUserId },
      });
    }

    if (event.type === 'session.ended') {
      const sessionData = event.data as unknown as ClerkSessionPayload;
      await insertAudit(db, {
        actor_user_id: null,
        action: 'SIGN_OUT',
        entity_type: 'session',
        metadata: { clerk_id: sessionData.user_id },
      });
    }

    if (event.type === 'session.token_refreshed') {
      const sessionData = event.data as unknown as ClerkSessionPayload;
      await insertAudit(db, {
        actor_user_id: null,
        action: 'TOKEN_REFRESH',
        entity_type: 'session',
        metadata: { clerk_id: sessionData.user_id },
      });
    }

    res.json({ received: true });
  } catch (err) {
    console.error('[clerk-webhook] unhandled error', err);
    res.status(500).json({ error: 'internal_error' });
  }
});
