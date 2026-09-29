import express, { Router } from 'express';
import crypto from 'crypto';
import { config } from '../../config';
import { getDb } from '../../db';
import { subscriptionRecords, users } from '../../db/schema';
import { eq } from 'drizzle-orm';
import { handlePaymentCaptured, handlePaymentFailed } from '../../services/session-payment';
import { resolveEffectivePlan } from '../../services/subscription-reconciliation.service';
import { syncRevenueToZoho } from '../../lib/zoho-books';
import { invoicePlanOrderPayment } from '../../services/plan-order-invoicing';
import { plans } from '../../db/schema';

export const razorpayWebhookRouter = Router();

// POST /api/webhooks/razorpay
// HMAC-validated Razorpay webhook handler.
// Handles: subscription.activated, subscription.charged, subscription.cancelled, subscription.completed,
// payment.captured (Lifter-session payments + Zoho invoicing of one-time plan orders), payment.failed
razorpayWebhookRouter.post('/', express.raw({ type: 'application/json' }), async (req, res) => {
  const signature = req.headers['x-razorpay-signature'] as string;
  const webhookSecret = config.RAZORPAY_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error('[razorpay-webhook] RAZORPAY_WEBHOOK_SECRET is not set — rejecting request');
    res.status(500).json({ error: 'webhook_not_configured' });
    return;
  }

  if (!signature) {
    res.status(400).json({ error: 'missing_signature' });
    return;
  }

  const body = req.body as Buffer;
  const expectedSig = crypto
    .createHmac('sha256', webhookSecret)
    .update(body)
    .digest('hex');

  if (signature !== expectedSig) {
    res.status(400).json({ error: 'invalid_signature' });
    return;
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse((req.body as Buffer).toString()) as Record<string, unknown>;
  } catch {
    res.status(400).json({ error: 'invalid_json' });
    return;
  }

  const eventType = event['event'] as string;
  const payload = event['payload'] as Record<string, unknown>;

  // ── payment.captured — session order payment ────────────────────────────
  if (eventType === 'payment.captured') {
    const paymentEntity = (payload?.['payment'] as Record<string, unknown>)?.['entity'] as Record<string, unknown> | undefined;
    if (paymentEntity) {
      const orderId = paymentEntity['order_id'] as string | undefined;
      const paymentId = paymentEntity['id'] as string | undefined;
      const notes = paymentEntity['notes'] as Record<string, string> | undefined;

      if (orderId && paymentId && notes?.['session_payment_type'] === 'session') {
        try {
          await handlePaymentCaptured(orderId, paymentId);
        } catch (err) {
          console.error('[razorpay-webhook] payment.captured error', { orderId, paymentId, err });
        }
      } else if (orderId && paymentId && typeof paymentEntity['amount'] === 'number') {
        // Not a Lifter-session payment: if it's a one-time plan order (web
        // /create-order + /verify-payment purchase) it needs its Zoho GST
        // invoice, which the subscription.charged path below never fires for.
        // Anything else (no matching subscription_records row) is a no-op, and
        // this never throws — see plan-order-invoicing.ts.
        await invoicePlanOrderPayment({
          razorpayOrderId: orderId,
          razorpayPaymentId: paymentId,
          amountPaise: paymentEntity['amount'],
        });
      }
    }
    res.status(200).json({ received: true });
    return;
  }

  // ── payment.failed — session order payment genuinely failed (card declined,
  // etc.) — distinct from the Riser merely closing the checkout modal, which
  // is handled client-side (see book-session/page.tsx's onDismiss). Without
  // this, a failed payment left session_payments stuck at 'created' forever
  // and the session PENDING (visible to the Lifter) for up to 24h until the
  // response-expiry sweep caught it — see DRIFT-074's follow-up finding.
  if (eventType === 'payment.failed') {
    const paymentEntity = (payload?.['payment'] as Record<string, unknown>)?.['entity'] as Record<string, unknown> | undefined;
    if (paymentEntity) {
      const orderId = paymentEntity['order_id'] as string | undefined;
      const paymentId = paymentEntity['id'] as string | undefined;
      const notes = paymentEntity['notes'] as Record<string, string> | undefined;

      if (orderId && notes?.['session_payment_type'] === 'session') {
        try {
          await handlePaymentFailed(orderId, paymentId ?? null);
        } catch (err) {
          console.error('[razorpay-webhook] payment.failed error', { orderId, paymentId, err });
        }
      }
    }
    res.status(200).json({ received: true });
    return;
  }

  const subscriptionData = (payload?.['subscription'] as Record<string, unknown>)?.['entity'] as Record<string, unknown>;

  if (!subscriptionData) {
    res.status(200).json({ received: true });
    return;
  }

  const razorpaySubscriptionId = subscriptionData['id'] as string;
  const db = getDb();

  try {
    switch (eventType) {
      case 'subscription.activated':
      case 'subscription.charged': {
        const planSlug = (subscriptionData['notes'] as Record<string, string>)?.['plan_slug'];
        if (!planSlug) break;

        // Find and update subscription record
        const existing = await db
          .select()
          .from(subscriptionRecords)
          .where(eq(subscriptionRecords.razorpay_subscription_id, razorpaySubscriptionId));

        if (existing.length > 0) {
          await db
            .update(subscriptionRecords)
            .set({
              status: 'active',
              updated_at: new Date(),
              guarantee_start_at: existing[0].guarantee_start_at ?? new Date(),
            })
            .where(eq(subscriptionRecords.razorpay_subscription_id, razorpaySubscriptionId));

          // Sync plan to users table — resolved across every rail (this row
          // plus any other currently-active one, e.g. a mobile RevenueCat
          // subscription), never just this event's own tier. See
          // subscription-reconciliation.service.ts's policy note: highest
          // active tier wins.
          const effectiveTier = await resolveEffectivePlan(existing[0].user_id);
          await db
            .update(users)
            .set({ plan: effectiveTier, updated_at: new Date() })
            .where(eq(users.id, existing[0].user_id));

          // Zoho invoice — best-effort, never blocks/affects this webhook's
          // own response (see zoho-books.ts's header comment). Real charged
          // amount comes from this event's own payment entity, not plan.
          // price_inr, since a promo/proration credit can make them differ.
          const paymentEntity = (payload?.['payment'] as Record<string, unknown>)?.['entity'] as Record<string, unknown> | undefined;
          const amountPaise = paymentEntity?.['amount'] as number | undefined;
          if (amountPaise) {
            const [buyer] = await db.select().from(users).where(eq(users.id, existing[0].user_id));
            const [plan] = await db.select().from(plans).where(eq(plans.slug, planSlug));
            if (buyer) {
              await syncRevenueToZoho({
                customerName: buyer.name,
                customerEmail: buyer.email,
                amountInr: amountPaise / 100,
                description: plan?.display_name ?? planSlug,
                billingState: existing[0].billing_state ?? undefined,
                chargeGst: true,
                note: `Razorpay subscription ${razorpaySubscriptionId}`,
              });
            }
          }
        }
        break;
      }

      case 'subscription.cancelled':
      case 'subscription.completed':
      case 'subscription.expired': {
        const existing = await db
          .select()
          .from(subscriptionRecords)
          .where(eq(subscriptionRecords.razorpay_subscription_id, razorpaySubscriptionId));

        if (existing.length > 0) {
          const newStatus = eventType === 'subscription.cancelled' ? 'cancelled'
            : eventType === 'subscription.completed' ? 'completed'
            : 'expired';

          await db
            .update(subscriptionRecords)
            .set({
              status: newStatus as 'cancelled' | 'completed' | 'expired',
              cancelled_at: new Date(),
              updated_at: new Date(),
            })
            .where(eq(subscriptionRecords.razorpay_subscription_id, razorpaySubscriptionId));

          // Downgrade — but only after checking no *other* currently-active
          // subscription (any provider) still grants a tier. This row is
          // already flipped out of 'active' above, so it's correctly
          // excluded from this recomputation.
          const effectiveTier = await resolveEffectivePlan(existing[0].user_id);
          await db
            .update(users)
            .set({ plan: effectiveTier, updated_at: new Date() })
            .where(eq(users.id, existing[0].user_id));
        }
        break;
      }

      default:
        break;
    }
  } catch (err) {
    console.error('[razorpay-webhook] processing error', { eventType, err });
  }

  res.status(200).json({ received: true });
});

