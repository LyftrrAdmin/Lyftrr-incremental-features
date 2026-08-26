import { Router } from 'express';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { Webhook } from 'svix';
import { db } from '../../db';
import * as schema from '../../db/schema';
import { incomingRequestCorrelationId } from '../../lib/correlation-id';
import { insertDefaultUserSettings } from '../../services/user-settings.service';
import { generateUniqueReferralCode } from '../../services/referral.service';
import { enqueueTransactionalEmail } from '../../workers/transactional-email.queue';
import { isKnownEmailEventKey } from '../../lib/email/event-registry';
import {
  getPrimaryEmail,
  getFullName,
  extractRegistrationProfile,
  getVerifiedPhone,
  isRegistrationDobUnderage,
  extractReferralCode,
  tryAttributeReferral,
  insertUserIfPossible,
  insertAudit,
  type ClerkUserLike,
} from '../../services/user-provisioning.service';

export const clerkWebhookRouter = Router();

const webhookLog = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'clerk-webhook' },
});

type ClerkUserPayload = ClerkUserLike;

interface ClerkSessionPayload {
  user_id: string;
  user?: ClerkUserPayload;
}

// Raw webhook shape of Clerk's Email resource — snake_case, matching @clerk/backend's
// EmailJSON (see node_modules/@clerk/backend/dist/api/resources/JSON.d.ts). Only
// fires for a template that has "Delivered by Clerk" toggled off in the Dashboard.
interface ClerkEmailPayload {
  id: string;
  to_email_address?: string;
  subject?: string;
  /** Rendered HTML body. */
  body?: string;
  /** Rendered plain-text body. */
  body_plain?: string | null;
  /** Template slug, e.g. "password_changed", "verification_code". */
  slug?: string | null;
  delivered_by_clerk?: boolean;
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

        const registrationProfile = extractRegistrationProfile(data.unsafe_metadata, getVerifiedPhone(data));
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
        if (isRegistrationDobUnderage(data.unsafe_metadata)) {
          webhookLog.warn({
            event: 'webhook.clerk.underage_signup_detected',
            correlationId,
            clerkUserId: data.id,
            internalUserId: newUser.id,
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
      if (typeof db.select === 'function' && typeof db.delete === 'function') {
        const [existing] = await db
          .select({ id: schema.users.id, is_owner: schema.users.is_owner })
          .from(schema.users)
          .where(eq(schema.users.clerk_id, data.id))
          .limit(1);

        if (existing?.is_owner) {
          webhookLog.error({
            event: 'webhook.clerk.owner_delete_blocked',
            correlationId,
            clerkUserId: data.id,
            internalUserId: existing.id,
          });
        } else {
          await db.delete(schema.users).where(eq(schema.users.clerk_id, data.id));
        }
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

    if (event.type === 'email.created') {
      const emailData = event.data as unknown as ClerkEmailPayload;
      const svixId = typeof req.headers['svix-id'] === 'string' ? req.headers['svix-id'] : undefined;

      if (emailData.delivered_by_clerk) {
        // email.created fires for every email Clerk generates, not just
        // self-delivered ones — this is the normal case for any template that
        // still has "Delivered by Clerk" on (currently: verification code,
        // reset password code, magic link sign-in, invitation). Never
        // self-deliver something Clerk already sent.
        webhookLog.debug({
          event: 'webhook.clerk.email_created_skipped_still_delivered_by_clerk',
          correlationId,
          clerkEmailId: emailData.id,
          templateSlug: emailData.slug,
        });
      } else if (!svixId || !emailData.to_email_address || (!emailData.body && !emailData.body_plain)) {
        webhookLog.warn({
          event: 'webhook.clerk.email_created_missing_fields',
          correlationId,
          clerkEmailId: emailData.id,
          templateSlug: emailData.slug,
        });
      } else if (!emailData.slug || !isKnownEmailEventKey(emailData.slug)) {
        // A template slug we haven't registered — e.g. a new Clerk template
        // toggled to self-delivery before this codebase knows about it. Skip
        // rather than enqueue with an ungoverned event key.
        webhookLog.warn({
          event: 'webhook.clerk.email_created_unknown_template_slug',
          correlationId,
          clerkEmailId: emailData.id,
          templateSlug: emailData.slug,
        });
      } else {
        await enqueueTransactionalEmail(svixId, {
          to: emailData.to_email_address,
          subject: emailData.subject ?? '',
          htmlBody: emailData.body,
          textBody: emailData.body_plain ?? undefined,
          eventKey: emailData.slug,
          sourceId: emailData.id,
        });
        webhookLog.info({
          event: 'webhook.clerk.email_created_enqueued',
          correlationId,
          clerkEmailId: emailData.id,
          templateSlug: emailData.slug,
        });
      }
    }

    res.json({ received: true });
  } catch (err) {
    console.error('[clerk-webhook] unhandled error', err);
    res.status(500).json({ error: 'internal_error' });
  }
});
