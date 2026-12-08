import express, { Router } from 'express';
import crypto from 'crypto';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { config } from '../../config';
import { getDb } from '../../db';
import { subscriptionRecords, users } from '../../db/schema';
import { resolveEffectivePlan } from '../../services/subscription-reconciliation.service';
import { activateRevenueCatSubscription, resolvePlanSlugForEntitlement } from '../../services/revenuecat-entitlement.service';

export const revenuecatWebhookRouter = Router();

// RC's uppercase enum values -> our lowercase DB enums.
function mapStore(raw: string | undefined): 'app_store' | 'play_store' | null {
  if (raw === 'APP_STORE') return 'app_store';
  if (raw === 'PLAY_STORE') return 'play_store';
  return null; // other RC stores (stripe/promotional/amazon/...) aren't part of this integration
}

function mapEnvironment(raw: string | undefined): 'production' | 'sandbox' {
  return raw === 'SANDBOX' ? 'sandbox' : 'production'; // fail toward the safer, more-scrutinized value on anything unexpected
}

interface RevenueCatWebhookEvent {
  type: string;
  app_user_id: string;
  product_id?: string;
  entitlement_ids?: string[] | null;
  // Real payloads (confirmed via RC's dashboard "Send Test Event") include
  // both this and entitlement_ids — prefer the array, but some event types
  // may only populate the singular legacy field.
  entitlement_id?: string | null;
  environment?: string;
  store?: string;
  transaction_id?: string;
  original_transaction_id?: string;
  expiration_at_ms?: number | null;
  purchased_at_ms?: number;
  transferred_from?: string[];
  transferred_to?: string[];
}

/**
 * The stable per-subscription identifier across renewals — RC issues a new
 * transaction_id on each renewal but keeps original_transaction_id constant
 * for the life of that subscription, so this is what subscription_records
 * rows are keyed on (not the always-changing transaction_id).
 */
function subscriptionKey(event: RevenueCatWebhookEvent): string | null {
  return event.original_transaction_id ?? event.transaction_id ?? null;
}

/** The event's entitlement — prefer the array, fall back to the legacy singular field. */
function entitlementIdOf(event: RevenueCatWebhookEvent): string | undefined {
  return event.entitlement_ids?.[0] ?? event.entitlement_id ?? undefined;
}

// POST /api/webhooks/revenuecat
// Bearer-secret-authenticated (RC's own auth model — a static shared secret
// configured in the RC dashboard, not an HMAC computed from the body like
// Razorpay's webhooks). See
// _command-center/docs/mobile-subscription-billing-backend-plan.md §2 for
// the full event-mapping design this implements.
revenuecatWebhookRouter.post('/', express.raw({ type: 'application/json' }), async (req, res) => {
  const authHeader = req.headers['authorization'] as string | undefined;
  const webhookSecret = config.REVENUECAT_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error('[revenuecat-webhook] REVENUECAT_WEBHOOK_SECRET is not set — rejecting request');
    res.status(500).json({ error: 'webhook_not_configured' });
    return;
  }

  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'missing_authorization' });
    return;
  }
  const provided = authHeader.slice('Bearer '.length).trim();
  const expected = webhookSecret;
  // Timing-safe compare requires equal-length buffers — a length mismatch is
  // already a definite non-match, safe to short-circuit on before it.
  const isValid = provided.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  if (!isValid) {
    res.status(401).json({ error: 'invalid_authorization' });
    return;
  }

  let body: { event?: RevenueCatWebhookEvent };
  try {
    body = JSON.parse((req.body as Buffer).toString()) as { event?: RevenueCatWebhookEvent };
  } catch {
    res.status(400).json({ error: 'invalid_json' });
    return;
  }

  const event = body.event;
  if (!event?.type || !event.app_user_id) {
    res.status(200).json({ received: true }); // malformed/unrecognized payload — ack so RC doesn't retry forever
    return;
  }

  const db = getDb();
  const environment = mapEnvironment(event.environment);

  try {
    const [user] = await db.select().from(users).where(eq(users.id, event.app_user_id)).limit(1);
    if (!user) {
      // app_user_id not one of our real internal user IDs — either a
      // misconfigured mobile SDK init (see §2's critical linking
      // requirement) or a stale/test event. Ack without acting; alerting on
      // this systematically is a follow-up, not blocking v1.
      console.error('[revenuecat-webhook] unknown app_user_id', { app_user_id: event.app_user_id, type: event.type });
      res.status(200).json({ received: true });
      return;
    }

    switch (event.type) {
      case 'INITIAL_PURCHASE':
      case 'RENEWAL':
      case 'UNCANCELLATION':
      case 'PRODUCT_CHANGE': {
        const key = subscriptionKey(event);
        const entitlementId = entitlementIdOf(event);
        const planSlug = await resolvePlanSlugForEntitlement(entitlementId);
        if (!key || !planSlug) {
          console.error('[revenuecat-webhook] cannot resolve subscription key or plan_slug', { type: event.type, entitlementId, key });
          break;
        }

        await activateRevenueCatSubscription({
          userId: user.id,
          planSlug,
          subscriptionKey: key,
          store: mapStore(event.store),
          environment,
          periodStart: event.purchased_at_ms ? new Date(event.purchased_at_ms) : null,
          periodEnd: event.expiration_at_ms ? new Date(event.expiration_at_ms) : null,
        });
        break;
      }

      case 'CANCELLATION': {
        // Still entitles the user through expires_date — do not downgrade
        // here, only on EXPIRATION. Cancel just stops auto-renewal.
        const key = subscriptionKey(event);
        if (!key) break;
        await db
          .update(subscriptionRecords)
          .set({ cancelled_at: new Date(), updated_at: new Date() })
          .where(and(eq(subscriptionRecords.revenuecat_subscription_id, key), eq(subscriptionRecords.provider, 'revenuecat')));
        break;
      }

      case 'EXPIRATION': {
        const now = new Date();
        const key = subscriptionKey(event);
        const [existing] = key
          ? await db
            .select()
            .from(subscriptionRecords)
            .where(and(eq(subscriptionRecords.revenuecat_subscription_id, key), eq(subscriptionRecords.provider, 'revenuecat')))
            .limit(1)
          : [];

        if (existing) {
          await db
            .update(subscriptionRecords)
            .set({ status: 'expired', cancelled_at: existing.cancelled_at ?? now, updated_at: now })
            .where(eq(subscriptionRecords.id, existing.id));
        }

        // POST /verify-revenuecat records the same store subscription under a
        // different key (the app's transaction id, not original_transaction_id),
        // so this event never matches that row. When RevenueCat ends the
        // subscription early — refund, revocation — that row's own period end
        // is still in the future and it would keep granting the tier. Expire
        // every still-active copy of this user's subscription to the same plan
        // in the same store and environment as well. (A second, genuinely
        // separate subscription on another store account is re-activated by
        // its next RENEWAL or the app's next verify call, both of which
        // re-check with RevenueCat.)
        //
        // There may be no row under RevenueCat's key at all: the purchase's
        // INITIAL_PURCHASE never reached this environment (for example, the
        // webhook was not yet sending that environment's events), so only the
        // app's verify row exists. Then the subscription is identified from
        // the event itself — its user, entitlement, store and environment.
        const ownerId = existing?.user_id ?? user.id;
        const planSlug = existing?.plan_slug ?? await resolvePlanSlugForEntitlement(entitlementIdOf(event));
        const store = existing ? existing.store : mapStore(event.store);
        const recordEnvironment = existing ? existing.environment : environment;
        if (planSlug) {
          await db
            .update(subscriptionRecords)
            .set({ status: 'expired', cancelled_at: existing?.cancelled_at ?? now, updated_at: now })
            .where(and(
              eq(subscriptionRecords.user_id, ownerId),
              eq(subscriptionRecords.provider, 'revenuecat'),
              eq(subscriptionRecords.plan_slug, planSlug),
              eq(subscriptionRecords.status, 'active'),
              existing ? ne(subscriptionRecords.id, existing.id) : undefined,
              store ? eq(subscriptionRecords.store, store) : isNull(subscriptionRecords.store),
              recordEnvironment ? eq(subscriptionRecords.environment, recordEnvironment) : isNull(subscriptionRecords.environment),
            ));
        }

        // Always recompute, even when no row matched: an EXPIRATION that
        // changes no row must still bring users.plan back in line with the
        // entitlement rule (a verify row whose period has already ended
        // grants nothing, but users.plan would otherwise keep the old tier).
        const effectiveTier = await resolveEffectivePlan(ownerId);
        await db.update(users).set({ plan: effectiveTier, updated_at: now }).where(eq(users.id, ownerId));
        break;
      }

      // Grace period / billing retry — Apple/Google's own retry logic may
      // still recover this. Reuse 'halted', the same term Razorpay's own
      // vocabulary already uses for its equivalent retry state. Google-only
      // SUBSCRIPTION_PAUSED (user paused rather than cancelled) is treated
      // the same way for now: still active until the pause takes effect,
      // then EXPIRATION handles the real downgrade.
      case 'BILLING_ISSUE':
      case 'SUBSCRIPTION_PAUSED': {
        const key = subscriptionKey(event);
        if (!key) break;
        await db
          .update(subscriptionRecords)
          .set({ status: 'halted', updated_at: new Date() })
          .where(and(eq(subscriptionRecords.revenuecat_subscription_id, key), eq(subscriptionRecords.provider, 'revenuecat')));
        break;
      }

      case 'TRANSFER': {
        // Rare device/account-transfer edge case — re-point the row's
        // user_id to the new owner and recompute both sides' effective plan.
        const key = subscriptionKey(event);
        const toAppUserId = event.transferred_to?.[0];
        if (!key || !toAppUserId) break;

        const [existing] = await db
          .select()
          .from(subscriptionRecords)
          .where(and(eq(subscriptionRecords.revenuecat_subscription_id, key), eq(subscriptionRecords.provider, 'revenuecat')))
          .limit(1);
        if (!existing) break;

        const [newOwner] = await db.select().from(users).where(eq(users.id, toAppUserId)).limit(1);
        if (!newOwner) break;

        const previousOwnerId = existing.user_id;
        await db
          .update(subscriptionRecords)
          .set({ user_id: newOwner.id, updated_at: new Date() })
          .where(eq(subscriptionRecords.id, existing.id));

        const [previousTier, newTier] = await Promise.all([
          resolveEffectivePlan(previousOwnerId),
          resolveEffectivePlan(newOwner.id),
        ]);
        await db.update(users).set({ plan: previousTier, updated_at: new Date() }).where(eq(users.id, previousOwnerId));
        await db.update(users).set({ plan: newTier, updated_at: new Date() }).where(eq(users.id, newOwner.id));
        break;
      }

      default:
        break; // unrecognized/future RC event type — ack, no action
    }
  } catch (err) {
    console.error('[revenuecat-webhook] processing error', { type: event.type, err });
  }

  res.status(200).json({ received: true });
});
