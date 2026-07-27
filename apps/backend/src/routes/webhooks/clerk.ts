import { Router } from 'express';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { Webhook } from 'svix';
import { db } from '../../db';
import * as schema from '../../db/schema';
import { incomingRequestCorrelationId } from '../../lib/correlation-id';
import { insertDefaultUserSettings } from '../../services/user-settings.service';
import { generateUniqueReferralCode, attributeReferralSignup } from '../../services/referral.service';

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
  // Client-writable sign-up metadata — registration profile fields from /auth/register
  unsafe_metadata?: Record<string, unknown>;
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

/**
 * Registration profile fields the register screen stashes in Clerk unsafeMetadata.
 * unsafe_metadata is client-writable, so every field is re-validated here before
 * it touches the DB; anything malformed is dropped, never rejected (the sign-up
 * itself already succeeded — profile data is best-effort).
 */
function extractRegistrationProfile(
  meta: Record<string, unknown> | undefined,
): Partial<typeof schema.profiles.$inferInsert> {
  if (!meta) return {};
  const profile: Partial<typeof schema.profiles.$inferInsert> = {};

  if (typeof meta['phone'] === 'string' && /^\+?[0-9][0-9 -]{5,17}$/.test(meta['phone'].trim())) {
    profile.phone = meta['phone'].trim();
  }
  if (
    typeof meta['date_of_birth'] === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(meta['date_of_birth']) &&
    !Number.isNaN(Date.parse(meta['date_of_birth']))
  ) {
    profile.date_of_birth = meta['date_of_birth'];
  }
  if (typeof meta['gender'] === 'string' && meta['gender'].length > 0 && meta['gender'].length <= 40) {
    profile.gender = meta['gender'];
  }
  if (
    Array.isArray(meta['languages']) &&
    meta['languages'].every((l): l is string => typeof l === 'string' && l.length > 0 && l.length <= 40)
  ) {
    profile.languages = meta['languages'].slice(0, 20);
  }
  return profile;
}

/** The referral code the signup screen forwards via unsafeMetadata.ref (see RegisterPanel.tsx). */
function extractReferralCode(meta: Record<string, unknown> | undefined): string | null {
  if (!meta) return null;
  const ref = meta['ref'];
  return typeof ref === 'string' && /^[A-Z0-9]{6,12}$/.test(ref) ? ref : null;
}

/** Attributes a signup to a referrer if it carried a valid referral code. Never
 * throws — attribution failing must never affect the (already-succeeded) signup. */
async function tryAttributeReferral(
  code: string | null,
  newUserId: string,
  newUserEmail: string,
  correlationId: string | undefined,
): Promise<void> {
  if (!code) return;
  try {
    const result = await attributeReferralSignup({ code, referredUserId: newUserId, referredUserEmail: newUserEmail });
    webhookLog.info({ event: 'webhook.clerk.referral_attribution', correlationId, internalUserId: newUserId, result });
  } catch (err) {
    webhookLog.error({
      event: 'webhook.clerk.referral_attribution_failed',
      correlationId,
      internalUserId: newUserId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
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
      const referralCode = await generateUniqueReferralCode(db);

      const newUser = await insertUserIfPossible(db, {
        clerk_id: data.id,
        email,
        name,
        avatar_url: data.image_url ?? null,
        user_type: 'riser',
        referral_code: referralCode,
      });

      if (newUser) {
        await tryAttributeReferral(extractReferralCode(data.unsafe_metadata), newUser.id, email, correlationId);
        webhookLog.info({
          event: 'webhook.clerk.user_created',
          correlationId,
          clerkUserId: data.id,
          internalUserId: newUser.id,
        });
        await insertDefaultUserSettings(newUser.id);

        const registrationProfile = extractRegistrationProfile(data.unsafe_metadata);
        if (Object.keys(registrationProfile).length > 0) {
          await db
            .insert(schema.profiles)
            .values({ user_id: newUser.id, ...registrationProfile })
            .onConflictDoNothing();
          webhookLog.info({
            event: 'webhook.clerk.registration_profile_synced',
            correlationId,
            internalUserId: newUser.id,
            fields: Object.keys(registrationProfile),
          });
        }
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
        const referralCode = await generateUniqueReferralCode(db);

        const newUser = await insertUserIfPossible(db, {
          clerk_id: clerkUserId,
          email,
          name,
          avatar_url: embeddedUser.image_url ?? null,
          user_type: 'riser',
          referral_code: referralCode,
        });

        if (newUser) {
          webhookLog.info({
            event: 'webhook.clerk.user_created_via_session',
            correlationId,
            clerkUserId,
            internalUserId: newUser.id,
          });
          await insertDefaultUserSettings(newUser.id);
          await tryAttributeReferral(extractReferralCode(embeddedUser.unsafe_metadata), newUser.id, email, correlationId);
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
