import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}
import { and, desc, eq, gt, isNull, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '../config';
import { getDb } from '../db';
import { auditLogs, plans, promoCodes, subscriptionRecords, users, type PlanGateFlags } from '../db/schema';
import { authenticateTrajectoryRequest } from '../middleware/trajectory-auth';
import { getRazorpay } from '../lib/razorpay';
import { getRedisClient } from '../lib/redis';
import { businessLogger } from '../lib/business-log';
import { requireAdmin } from '../lib/require-admin';
import { findPendingReferralCredit, markReferralCreditApplied } from '../services/referral.service';
import { baseTier, deriveFeatureBullets, deriveMissingCapabilities, nextTierUp } from '../lib/plan-feature-copy';
import { planTierRank, type PlanTier } from '@lyftrr/constants';
import {
  fetchRevenueCatSubscriber,
  isEntitlementActive,
  subscriptionFor,
  RevenueCatApiError,
  RevenueCatNotConfiguredError,
} from '../lib/revenuecat';
import { fetchInvoicePdf, ZohoUnavailableError } from '../lib/zoho-books';
import { INVOICE_MESSAGE, sendInvoicePdf, sendInvoiceNotAvailable, sendInvoiceUnavailable } from '../lib/invoice-response';
import { createRateLimitMiddleware } from '../middleware/rate-limit';
import { activateRevenueCatSubscription, resolvePlanSlugForEntitlement } from '../services/revenuecat-entitlement.service';
import { resolveEntitlement } from '../services/subscription-reconciliation.service';

// Smallest positive charge we'll ever collect for a paid plan order. A genuine
// upgrade's prorated credit can cover most or nearly all of the new plan's
// price, but Razorpay requires a positive amount and a ₹0 order reads as a
// free upgrade, which isn't the intent — floor it here instead.
const MIN_CHARGE_INR = 1;

/**
 * Unused-time credit (INR) from an old plan's current period, applied toward
 * an immediate tier-upgrade order. Formula: (remaining days / total period
 * days) × old plan price, clamped to [0, old plan price] so clock skew or a
 * near-expired period can't produce a negative or over-sized credit.
 */
function computeProrationCreditInr(
  oldPlanSlug: string,
  oldPlanPriceInr: number,
  oldPeriodEnd: Date | null,
  now: Date,
): number {
  if (!oldPeriodEnd) return 0;
  const oldPeriodDays = oldPlanSlug.endsWith('-yearly') ? 365 : 30;
  const remainingMs = oldPeriodEnd.getTime() - now.getTime();
  const remainingDays = Math.max(0, Math.min(oldPeriodDays, remainingMs / (24 * 60 * 60 * 1000)));
  return Math.round((remainingDays / oldPeriodDays) * oldPlanPriceInr);
}

function toBaseTier(slug: string): string {
  return slug.replace(/-monthly$|-yearly$/, '');
}

export const paymentsRouter = Router();

const PLANS_CACHE_KEY = 'payments:plans:v1';
const PLANS_CACHE_TTL_SEC = 60 * 60; // 1 hour

interface RazorpayPlan {
  id: string;
  item: { amount: number; currency: string; name: string };
  period: string;
  interval: number;
}

// GET /api/payments/plans
// Returns active plans merging DB metadata with live Razorpay amounts.
// Amounts are cached in Redis for 1 hour — Razorpay is the price source of truth.
paymentsRouter.get('/plans', async (_req, res) => {
  try {
    const redis = getRedisClient();

    // Serve from Redis cache if fresh
    const cached = await redis.get(PLANS_CACHE_KEY);
    if (cached) {
      res.json({ plans: JSON.parse(cached), source: 'cache' });
      return;
    }

    const db = getDb();
    const dbPlans = await db.select().from(plans).where(eq(plans.is_active, true));

    // Build a map of razorpay_plan_id → DB row for paid plans
    const rzpIdToDbPlan = new Map(
      dbPlans
        .filter((p) => p.razorpay_plan_id)
        .map((p) => [p.razorpay_plan_id!, p]),
    );

    // Fetch live plans from Razorpay if keys are configured
    let rzpPlansById = new Map<string, RazorpayPlan>();
    if (config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET) {
      const rzp = getRazorpay();
      const { items } = (await rzp.plans.all({ count: 50 })) as { items: RazorpayPlan[] };
      rzpPlansById = new Map(items.map((p) => [p.id, p]));
    }

    // One gates row per base tier — preferring -monthly, matching the exact
    // convention lib/plan-features.ts's CANONICAL_SLUG already uses (a
    // tier's monthly/yearly rows always carry identical gates) — used below
    // to find "the next tier up"'s gates for the missing-capabilities upsell.
    const gatesByTier = new Map<string, PlanGateFlags>();
    for (const p of dbPlans) {
      const tier = baseTier(p.slug);
      if (!p.slug.endsWith('-yearly') || !gatesByTier.has(tier)) gatesByTier.set(tier, p.gates);
    }

    // Merge: use Razorpay amount when available, fall back to DB price
    const merged = dbPlans.map((plan) => {
      const rzpPlan = plan.razorpay_plan_id ? rzpPlansById.get(plan.razorpay_plan_id) : null;
      return {
        slug:             plan.slug,
        display_name:     plan.display_name,
        price_inr:        rzpPlan ? Math.round(rzpPlan.item.amount / 100) : plan.price_inr,
        price_paise:      rzpPlan ? rzpPlan.item.amount : plan.price_inr * 100,
        billing_period:   plan.billing_period,
        session_limit:    plan.session_limit,
        // Derived fresh from this row's own gates/quotas, never the stored
        // `features` column (vestigial — see its schema comment) — so this
        // can't silently contradict what's actually enforced the way the old
        // hand-typed copy already had (e.g. claiming a fixed session count
        // for a plan whose session_limit was actually unlimited).
        features: [
          ...deriveFeatureBullets(plan.gates, {
            session_limit: plan.session_limit,
            refinement_limit: plan.refinement_limit,
            pulse_insights_per_week: plan.pulse_insights_per_week,
          }),
          ...plan.marketing_extras,
        ],
        // "What you're missing, upgrade to get it" — capabilities the next
        // tier up has that this one doesn't. Empty for the top tier.
        missing_features: deriveMissingCapabilities(
          plan.gates,
          gatesByTier.get(nextTierUp(baseTier(plan.slug)) ?? '') ?? null,
        ),
        razorpay_plan_id: plan.razorpay_plan_id,
        is_active:        plan.is_active,
      };
    });

    await redis.set(PLANS_CACHE_KEY, JSON.stringify(merged), 'EX', PLANS_CACHE_TTL_SEC);

    res.json({ plans: merged, source: 'live' });
  } catch (err) {
    console.error('[payments] get-plans error', err);
    res.status(500).json({ error: 'failed_to_fetch_plans' });
  }
});

// GET /api/payments/validate-promo?code=LAUNCH20&planSlug=rise-monthly
// Returns discount info for a promo code without consuming it.
paymentsRouter.get('/validate-promo', asyncRoute(async (req, res) => {
  const code = (req.query['code'] as string | undefined)?.toUpperCase();
  const planSlug = req.query['planSlug'] as string | undefined;

  if (!code || !planSlug) {
    res.status(400).json({ error: 'code and planSlug are required' });
    return;
  }

  const db = getDb();
  const [promo] = await db
    .select()
    .from(promoCodes)
    .where(and(eq(promoCodes.code, code), eq(promoCodes.is_active, true)))
    .limit(1);

  if (!promo) {
    res.status(404).json({ valid: false, error: 'invalid_promo_code' });
    return;
  }

  const now = new Date();
  if (promo.valid_from && promo.valid_from > now) {
    res.status(400).json({ valid: false, error: 'promo_not_yet_active' });
    return;
  }
  if (promo.valid_until && promo.valid_until < now) {
    res.status(400).json({ valid: false, error: 'promo_expired' });
    return;
  }
  if (promo.max_uses !== null && promo.use_count >= promo.max_uses) {
    res.status(400).json({ valid: false, error: 'promo_exhausted' });
    return;
  }

  const [plan] = await db.select().from(plans).where(eq(plans.slug, planSlug));
  const basePrice = plan?.price_inr ?? 0;
  const discountInr = promo.discount_flat_inr
    ?? (promo.discount_pct ? Math.round(basePrice * promo.discount_pct / 100) : 0);

  res.json({
    valid:          true,
    code:           promo.code,
    discountInr,
    discountPct:    promo.discount_pct,
    finalPriceInr:  Math.max(0, basePrice - discountInr),
    description:    promo.description,
  });
}));

// POST /api/payments/create-subscription
// Creates a Razorpay subscription for a paid plan and records intent in DB.
// Discover plan is free — no Razorpay call needed.
paymentsRouter.post('/create-subscription', asyncRoute(async (req, res) => {
  const { userId, planSlug, promoCode } = req.body as {
    userId: string;
    planSlug: string;
    promoCode?: string;
  };

  if (!userId || !planSlug) {
    res.status(400).json({ error: 'userId and planSlug are required' });
    return;
  }

  if (planSlug === 'discover') {
    res.status(400).json({ error: 'Discover plan is free — no subscription needed' });
    return;
  }

  const db = getDb();

  const [plan] = await db.select().from(plans).where(eq(plans.slug, planSlug));
  if (!plan) {
    res.status(404).json({ error: 'plan_not_found' });
    return;
  }

  if (!plan.razorpay_plan_id) {
    res.status(503).json({ error: 'razorpay_plan_not_configured' });
    return;
  }

  // Validate the Clerk session token when present and assert it belongs to userId.
  const authHeader = req.headers['authorization'];
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    const secret = process.env['CLERK_SECRET_KEY'];
    if (secret) {
      try {
        const { verifyToken } = await import('@clerk/backend');
        const payload = await verifyToken(token, { secretKey: secret });
        if (payload?.sub !== userId) {
          res.status(403).json({ error: 'token_user_mismatch' });
          return;
        }
      } catch {
        res.status(401).json({ error: 'invalid_token' });
        return;
      }
    }
  }

  const [user] = await db.select().from(users).where(eq(users.clerk_id, userId));
  if (!user) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }

  try {
    const rzp = getRazorpay();

    // Cancel all stale 'created' subscriptions (same plan or other plans) and
    // always create a fresh one so auth_amount is always current.
    const otherPending = await db
      .select()
      .from(subscriptionRecords)
      .where(
        and(
          eq(subscriptionRecords.user_id, user.id),
          eq(subscriptionRecords.status, 'created'),
        ),
      );

    for (const stale of otherPending) {
      try {
        if (stale.razorpay_subscription_id) {
          await rzp.subscriptions.cancel(stale.razorpay_subscription_id, false);
        }
      } catch {
        // best-effort — don't block the new subscription if Razorpay cancel fails
      }
      await db
        .update(subscriptionRecords)
        .set({ status: 'cancelled' })
        .where(eq(subscriptionRecords.id, stale.id));
    }

    // Validate and record promo code if provided.
    let discountAppliedInr: number | undefined;
    let validatedPromoCode: string | undefined;
    if (promoCode) {
      const normalised = promoCode.toUpperCase();
      const [promo] = await db
        .select()
        .from(promoCodes)
        .where(and(eq(promoCodes.code, normalised), eq(promoCodes.is_active, true)))
        .limit(1);

      const now = new Date();
      const isValid =
        promo &&
        (!promo.valid_from || promo.valid_from <= now) &&
        (!promo.valid_until || promo.valid_until >= now) &&
        (promo.max_uses === null || promo.use_count < promo.max_uses);

      if (isValid) {
        discountAppliedInr = promo.discount_flat_inr
          ?? (promo.discount_pct ? Math.round(plan.price_inr * promo.discount_pct / 100) : 0);
        validatedPromoCode = normalised;
        // Increment use_count atomically
        await db
          .update(promoCodes)
          .set({ use_count: promo.use_count + 1 })
          .where(eq(promoCodes.id, promo.id));
      }
      // Invalid promo: silently ignore (don't block checkout, just don't apply discount)
    }

    // No promo code applied — check for a pending referral reward credit instead.
    let referralRewardId: string | undefined;
    if (!validatedPromoCode) {
      const credit = await findPendingReferralCredit(user.id);
      if (credit) {
        discountAppliedInr = credit.rewardType === 'discount_flat_inr'
          ? credit.rewardValue
          : Math.round(plan.price_inr * credit.rewardValue / 100);
        referralRewardId = credit.rewardId;
      }
    }

    // Razorpay accepts 1–1000 for total_count (0 is rejected).
    // Use a large value so the subscription is effectively perpetual —
    // monthly: 120 cycles = 10 years, yearly: 10 cycles = 10 years.
    // Users cancel via Razorpay's cancel API (webhook handles downgrade).
    const isAnnual = planSlug.endsWith('-yearly');
    const total_count = isAnnual ? 10 : 120;

    const subscription = await rzp.subscriptions.create({
      plan_id:     plan.razorpay_plan_id,
      total_count,
      quantity:    1,
      notes: {
        user_id:    userId,
        plan_slug:  planSlug,
        user_email: user.email,
      },
    });

    const [record] = await db
      .insert(subscriptionRecords)
      .values({
        user_id:                  user.id,
        plan_slug:                planSlug,
        razorpay_subscription_id: subscription.id,
        status:                   'created',
        promo_code:               validatedPromoCode,
        discount_applied_inr:     discountAppliedInr,
      })
      .returning({ id: subscriptionRecords.id });

    if (referralRewardId) {
      await markReferralCreditApplied(referralRewardId, record.id);
    }

    businessLogger(req)?.info({
      event: 'payments.subscription_intent_created',
      planSlug,
      userId,
      subscriptionId:       subscription.id,
      subscriptionRecordId: record.id,
    });

    res.json({
      subscriptionId:  subscription.id,
      recordId:        record.id,
      razorpayKeyId:   config.RAZORPAY_KEY_ID,
      planDisplayName: plan.display_name,
      priceInr:        plan.price_inr,
    });
  } catch (err) {
    console.error('[payments] create-subscription error', err);
    res.status(500).json({ error: 'subscription_creation_failed' });
  }
}));

// GET /api/payments/subscription-status/:subscriptionId
// Polled by the frontend after payment success to detect when the webhook has
// upgraded users.plan. Returns the current status and the user's plan tier.
paymentsRouter.get('/subscription-status/:subscriptionId', asyncRoute(async (req, res) => {
  const subscriptionId = req.params['subscriptionId'] as string;

  const db = getDb();
  const [record] = await db
    .select({
      status:   subscriptionRecords.status,
      planSlug: subscriptionRecords.plan_slug,
      userId:   subscriptionRecords.user_id,
    })
    .from(subscriptionRecords)
    .where(eq(subscriptionRecords.razorpay_subscription_id, subscriptionId))
    .limit(1);

  if (!record) {
    res.status(404).json({ error: 'subscription_not_found' });
    return;
  }

  const [user] = await db
    .select({ plan: users.plan })
    .from(users)
    .where(eq(users.id, record.userId))
    .limit(1);

  res.json({
    status:      record.status,
    planSlug:    record.planSlug,
    userPlan:    user?.plan ?? 'discover',
    isActive:    record.status === 'active',
  });
}));

// POST /api/payments/create-order
// Creates a Razorpay Order (one-time, prepaid). User is charged the full plan
// amount upfront — no UPI mandate / ₹5 auth charge.
paymentsRouter.post('/create-order', asyncRoute(async (req, res) => {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const secret = process.env['CLERK_SECRET_KEY'];
  if (!secret) { res.status(500).json({ error: 'server_misconfigured' }); return; }

  let clerkUserId: string;
  try {
    const { verifyToken } = await import('@clerk/backend');
    const payload = await verifyToken(token, { secretKey: secret });
    clerkUserId = payload.sub;
  } catch {
    res.status(401).json({ error: 'invalid_token' });
    return;
  }

  const { planSlug, promoCode, billingState } = req.body as {
    planSlug: string;
    promoCode?: string;
    // Buyer's state, collected at checkout — not part of the user's profile.
    // Threaded through to subscriptionRecords so the eventual Zoho Books
    // invoice (see webhooks/razorpay.ts) can compute GST correctly. Optional:
    // a missing value just means that invoice falls back to Lyftrr's own
    // registered state (ZOHO_BOOKS_COMPANY_STATE), which is wrong for an
    // out-of-state buyer but never blocks the payment itself.
    billingState?: string;
  };

  if (!planSlug) {
    res.status(400).json({ error: 'planSlug is required' });
    return;
  }
  if (planSlug === 'discover') {
    res.status(400).json({ error: 'Discover plan is free — no order needed' });
    return;
  }

  const db = getDb();
  const [plan] = await db.select().from(plans).where(eq(plans.slug, planSlug));
  if (!plan) { res.status(404).json({ error: 'plan_not_found' }); return; }

  const [user] = await db.select().from(users).where(eq(users.clerk_id, clerkUserId)).limit(1);
  if (!user) { res.status(404).json({ error: 'user_not_found' }); return; }

  try {
    const rzp = getRazorpay();
    const now = new Date();

    // Cancel all stale 'created' orders so only one pending order exists at a time.
    const pendingOrders = await db
      .select()
      .from(subscriptionRecords)
      .where(and(eq(subscriptionRecords.user_id, user.id), eq(subscriptionRecords.status, 'created')));

    for (const stale of pendingOrders) {
      await db
        .update(subscriptionRecords)
        .set({ status: 'cancelled', updated_at: now })
        .where(eq(subscriptionRecords.id, stale.id));
    }

    // Detect an active period — if one exists, stack the new order after it.
    const [activeRecord] = await db
      .select()
      .from(subscriptionRecords)
      .where(
        and(
          eq(subscriptionRecords.user_id, user.id),
          eq(subscriptionRecords.status, 'active'),
          gt(subscriptionRecords.current_period_end, now),
        ),
      )
      .limit(1);

    // A genuine tier UPGRADE (moving to a strictly higher tier than the
    // currently active plan) activates immediately with proration, instead of
    // stacking behind the current period like a same-tier renewal or a
    // downgrade does. toBaseTier() strips the -monthly/-yearly suffix so the
    // comparison is tier-only, not billing-interval-only (e.g. rise-yearly →
    // rise-monthly is a same-tier renewal, not an upgrade).
    const newTier = toBaseTier(planSlug) as PlanTier;
    const currentTier = activeRecord ? (toBaseTier(activeRecord.plan_slug) as PlanTier) : null;
    const isUpgrade = !!activeRecord && !!currentTier && planTierRank(newTier) > planTierRank(currentTier);

    const isStacked = !!activeRecord && !isUpgrade;
    const periodDays = planSlug.endsWith('-yearly') ? 365 : 30;
    const periodStart = isStacked && activeRecord ? activeRecord.current_period_end! : now;
    const periodEnd = new Date(periodStart.getTime() + periodDays * 24 * 60 * 60 * 1000);

    // Apply promo if provided
    let discountAppliedInr: number | undefined;
    let validatedPromoCode: string | undefined;
    let finalAmountInr = plan.price_inr;

    if (promoCode) {
      const normalised = promoCode.toUpperCase();
      const [promo] = await db
        .select().from(promoCodes)
        .where(and(eq(promoCodes.code, normalised), eq(promoCodes.is_active, true)))
        .limit(1);

      const isValid = promo &&
        (!promo.valid_from || promo.valid_from <= now) &&
        (!promo.valid_until || promo.valid_until >= now) &&
        (promo.max_uses === null || promo.use_count < promo.max_uses);

      if (isValid) {
        discountAppliedInr = promo.discount_flat_inr
          ?? (promo.discount_pct ? Math.round(plan.price_inr * promo.discount_pct / 100) : 0);
        finalAmountInr = Math.max(0, plan.price_inr - discountAppliedInr);
        validatedPromoCode = normalised;
        await db.update(promoCodes)
          .set({ use_count: promo.use_count + 1 })
          .where(eq(promoCodes.id, promo.id));
      }
    }

    // No promo code applied — check for a pending referral reward credit instead.
    let referralRewardId: string | undefined;
    if (!validatedPromoCode) {
      const credit = await findPendingReferralCredit(user.id);
      if (credit) {
        discountAppliedInr = credit.rewardType === 'discount_flat_inr'
          ? credit.rewardValue
          : Math.round(plan.price_inr * credit.rewardValue / 100);
        finalAmountInr = Math.max(0, plan.price_inr - discountAppliedInr);
        referralRewardId = credit.rewardId;
      }
    }

    // Genuine upgrade: credit the unused remaining value of the old plan's
    // current period toward the new plan's price, on top of any promo/referral
    // discount already applied above. Charge is floored at MIN_CHARGE_INR —
    // never free, never negative.
    let prorationCreditInr = 0;
    if (isUpgrade && activeRecord) {
      const [oldPlan] = await db.select().from(plans).where(eq(plans.slug, activeRecord.plan_slug));
      if (oldPlan) {
        prorationCreditInr = computeProrationCreditInr(
          activeRecord.plan_slug,
          oldPlan.price_inr,
          activeRecord.current_period_end,
          now,
        );
      }
      if (prorationCreditInr > 0) {
        finalAmountInr = Math.max(MIN_CHARGE_INR, finalAmountInr - prorationCreditInr);
        discountAppliedInr = (discountAppliedInr ?? 0) + prorationCreditInr;
      }
    }

    const order = await rzp.orders.create({
      amount:   finalAmountInr * 100,
      currency: 'INR',
      receipt:  `order_${user.id.slice(0, 8)}_${Date.now()}`,
      notes:    { user_id: clerkUserId, plan_slug: planSlug, user_email: user.email },
    });

    const [record] = await db.insert(subscriptionRecords).values({
      user_id:                  user.id,
      plan_slug:                planSlug,
      razorpay_subscription_id: order.id,
      status:                   'created',
      promo_code:               validatedPromoCode,
      billing_state:            billingState,
      discount_applied_inr:     discountAppliedInr,
      proration_credit_inr:     prorationCreditInr > 0 ? prorationCreditInr : undefined,
      supersedes_record_id:     isUpgrade && activeRecord ? activeRecord.id : undefined,
      guarantee_start_at:       isStacked ? null : now,
      current_period_start:     periodStart,
      current_period_end:       periodEnd,
    }).returning({ id: subscriptionRecords.id });

    if (referralRewardId) {
      await markReferralCreditApplied(referralRewardId, record.id);
    }

    businessLogger(req)?.info({
      event: 'payments.order_intent_created',
      planSlug, userId: clerkUserId, orderId: order.id, recordId: record.id,
      isStacked, isUpgrade, prorationCreditInr,
    });

    res.json({
      orderId:          order.id,
      razorpayKeyId:    config.RAZORPAY_KEY_ID,
      planDisplayName:  plan.display_name,
      priceInr:         finalAmountInr,
      isStacked,
      isUpgrade,
      prorationCreditInr: prorationCreditInr > 0 ? prorationCreditInr : null,
      activeUntil:      isStacked && activeRecord ? activeRecord.current_period_end : null,
      stackedPeriodStart: isStacked ? periodStart : null,
      stackedPeriodEnd:   isStacked ? periodEnd : null,
    });
  } catch (err) {
    console.error('[payments] create-order error', err);
    res.status(500).json({ error: 'order_creation_failed' });
  }
}));

// POST /api/payments/verify-payment
// Called by frontend after Razorpay order payment success.
// Verifies HMAC signature, activates the plan, and updates the DB.
paymentsRouter.post('/verify-payment', asyncRoute(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body as {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  };

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    res.status(400).json({ error: 'missing_payment_fields' });
    return;
  }

  const keySecret = config.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    res.status(500).json({ error: 'razorpay_not_configured' });
    return;
  }

  const expectedSig = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (expectedSig !== razorpay_signature) {
    res.status(400).json({ error: 'invalid_signature' });
    return;
  }

  const db = getDb();
  const [record] = await db
    .select()
    .from(subscriptionRecords)
    .where(eq(subscriptionRecords.razorpay_subscription_id, razorpay_order_id))
    .limit(1);

  if (!record) {
    res.status(404).json({ error: 'order_record_not_found' });
    return;
  }

  try {
    const verifiedAt = new Date();

    // If period starts in the future this is a stacked order — mark queued, don't touch users.plan.
    const isStacked = !!(record.current_period_start && record.current_period_start > verifiedAt);
    const newStatus = isStacked ? 'queued' : 'active';

    await db.update(subscriptionRecords)
      .set({ status: newStatus, updated_at: verifiedAt })
      .where(eq(subscriptionRecords.id, record.id));

    if (!isStacked) {
      await db.update(users)
        .set({ plan: toBaseTier(record.plan_slug), updated_at: verifiedAt })
        .where(eq(users.id, record.user_id));

      // Immediate tier upgrade: end the superseded record's remaining term now.
      // Guarded on the superseded record still being 'active' so a retried
      // verify call (e.g. frontend network retry) is a no-op the second time —
      // it won't re-supersede or double-log an already-closed record.
      if (record.supersedes_record_id) {
        const [superseded] = await db
          .update(subscriptionRecords)
          .set({ status: 'superseded', cancelled_at: verifiedAt, updated_at: verifiedAt })
          .where(and(
            eq(subscriptionRecords.id, record.supersedes_record_id),
            eq(subscriptionRecords.status, 'active'),
          ))
          .returning({ id: subscriptionRecords.id, plan_slug: subscriptionRecords.plan_slug });

        if (superseded) {
          await db.insert(auditLogs).values({
            actor_user_id: record.user_id,
            action:        'SUBSCRIPTION_UPGRADED',
            entity_type:   'subscription_record',
            entity_id:     record.id,
            metadata: {
              superseded_record_id: superseded.id,
              old_plan_slug:        superseded.plan_slug,
              new_plan_slug:        record.plan_slug,
              proration_credit_inr: record.proration_credit_inr ?? 0,
              razorpay_order_id,
              razorpay_payment_id,
            },
          });
        }
      }
    }

    businessLogger(req)?.info({
      event: 'payments.order_verified',
      orderId: razorpay_order_id, paymentId: razorpay_payment_id,
      planSlug: record.plan_slug, userId: record.user_id, isStacked,
      supersedesRecordId: record.supersedes_record_id ?? null,
    });

    res.json({
      ok:                true,
      planSlug:          record.plan_slug,
      isStacked,
      isUpgrade:          !isStacked && !!record.supersedes_record_id,
      prorationCreditInr: record.proration_credit_inr ?? null,
      activeUntil:       isStacked ? record.current_period_start : record.current_period_end,
      stackedPeriodStart: isStacked ? record.current_period_start : null,
      stackedPeriodEnd:   isStacked ? record.current_period_end : null,
    });
  } catch (err) {
    console.error('[payments] verify-payment error', err);
    res.status(500).json({ error: 'verification_failed' });
  }
}));

/**
 * Which billing rail grants the user's current tier, in the vocabulary the
 * mobile app uses (`google_play`, not the DB's `play_store`). 'none' when no
 * subscription grants anything — including a RevenueCat row from a store
 * outside this integration, which the app could not send anywhere to manage.
 */
function billingSourceOf(
  record: { provider: 'razorpay' | 'revenuecat'; store: 'app_store' | 'play_store' | null } | null,
): 'razorpay' | 'app_store' | 'google_play' | 'none' {
  if (!record) return 'none';
  if (record.provider === 'razorpay') return 'razorpay';
  if (record.store === 'app_store') return 'app_store';
  if (record.store === 'play_store') return 'google_play';
  return 'none';
}

// GET /api/payments/my-plan-status
// Returns the authenticated user's current active plan and any queued (stacked) plan.
// Used by pricing page to show plan state and stack info.
paymentsRouter.get('/my-plan-status', asyncRoute(async (req, res) => {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const secret = process.env['CLERK_SECRET_KEY'];
  if (!secret) { res.status(500).json({ error: 'server_misconfigured' }); return; }

  let clerkUserId: string;
  try {
    const { verifyToken } = await import('@clerk/backend');
    const payload = await verifyToken(token, { secretKey: secret });
    clerkUserId = payload.sub;
  } catch {
    res.status(401).json({ error: 'invalid_token' });
    return;
  }

  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.clerk_id, clerkUserId)).limit(1);
  if (!user) { res.status(404).json({ error: 'user_not_found' }); return; }

  // Same rule that writes users.plan (subscription-reconciliation.service.ts),
  // so what the apps show can never disagree with the stored plan: an expired
  // period, a blocked sandbox purchase, or a stale renewal never shows here.
  const { tier: effectiveTier, grantingRecord: activeRecord } = await resolveEntitlement(user.id);

  const [queuedRecord] = await db
    .select()
    .from(subscriptionRecords)
    .where(and(
      eq(subscriptionRecords.user_id, user.id),
      eq(subscriptionRecords.status, 'queued'),
    ))
    .limit(1);

  res.json({
    plan:        user.plan,
    // Top-level, what the mobile app reads (useEntitlements.ts): the tier the
    // user really has now, and which rail grants it — so "Manage
    // subscription" can send App Store / Google Play subscribers to their
    // store's own management screen.
    effectiveTier,
    billingSource: billingSourceOf(activeRecord),
    active: activeRecord ? {
      planSlug:    activeRecord.plan_slug,
      periodStart: activeRecord.current_period_start,
      periodEnd:   activeRecord.current_period_end,
      provider:    activeRecord.provider,
      billingSource: activeRecord.store,
    } : null,
    queued: queuedRecord ? {
      planSlug:    queuedRecord.plan_slug,
      periodStart: queuedRecord.current_period_start,
      periodEnd:   queuedRecord.current_period_end,
      provider:    queuedRecord.provider,
      billingSource: queuedRecord.store,
    } : null,
  });
}));

// POST /api/payments/verify-revenuecat
// App-triggered sync after a mobile purchase/restore completes — the same
// endpoint covers both, since RevenueCat's CustomerInfo reports current
// entitlement state either way. Complements (does not replace) the
// /api/webhooks/revenuecat server-to-server webhook, which stays the source
// of truth for renewals/cancellations/expirations that happen when the app
// isn't open. See mobile-subscription-billing-backend-plan.md §3.
//
// Body: { entitlementId: string, appUserId?: string }
// `appUserId` is accepted only as an optional sanity check against the
// authenticated caller — never as the lookup key. Every other field a naive
// client-trust implementation might read from the request (isActive,
// planSlug, productId, transactionId-as-proof) is NOT trusted here: this
// handler independently calls RevenueCat's own API to fetch the caller's
// real, RC-verified entitlement state and activates based on that response
// only. See lib/revenuecat.ts's header comment for why.
paymentsRouter.post('/verify-revenuecat', asyncRoute(async (req, res) => {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const { entitlementId, appUserId } = req.body as { entitlementId?: string; appUserId?: string };
  if (!entitlementId || typeof entitlementId !== 'string') {
    res.status(400).json({ error: 'validation_error', message: 'entitlementId is required' });
    return;
  }
  if (appUserId && appUserId !== ctx.userId) {
    res.status(400).json({ error: 'app_user_id_mismatch' });
    return;
  }

  let subscriber;
  try {
    subscriber = await fetchRevenueCatSubscriber(ctx.userId);
  } catch (err) {
    if (err instanceof RevenueCatNotConfiguredError) {
      console.error('[verify-revenuecat] REVENUECAT_SECRET_API_KEY not set');
      res.status(500).json({ error: 'revenuecat_not_configured' });
      return;
    }
    if (err instanceof RevenueCatApiError) {
      console.error('[verify-revenuecat] RevenueCat API error', err);
      res.status(502).json({ error: 'revenuecat_api_error' });
      return;
    }
    throw err;
  }

  const entitlement = subscriber?.entitlements[entitlementId];
  if (!subscriber || !entitlement || !isEntitlementActive(subscriber, entitlementId)) {
    // Genuinely not active per RC (nothing purchased yet, already expired, or
    // a restore with no real entitlement) — not an error. Never treat this
    // as a downgrade signal; that's the webhook's EXPIRATION event's job.
    const [current] = await getDb().select({ plan: users.plan }).from(users).where(eq(users.id, ctx.userId)).limit(1);
    res.json({ activated: false, plan: current?.plan ?? 'discover' });
    return;
  }
  const planSlug = await resolvePlanSlugForEntitlement(entitlementId);
  if (!planSlug) {
    console.error('[verify-revenuecat] no plan configured for entitlement', { entitlementId });
    res.status(500).json({ error: 'plan_not_configured' });
    return;
  }

  const subscription = subscriptionFor(subscriber, entitlement.product_identifier);
  const store = subscription?.store === 'app_store' ? 'app_store' as const
    : subscription?.store === 'play_store' ? 'play_store' as const
    : null;
  const environment: 'production' | 'sandbox' = subscription?.is_sandbox ? 'sandbox' : 'production';

  // Best-effort stable key: prefer RC's own subscription purchase date +
  // product as a natural key when the client doesn't send a transactionId
  // (it should, but this endpoint must not fail the whole verification over
  // a missing bookkeeping field the security decision doesn't depend on).
  const clientTransactionId = (req.body as { transactionId?: string }).transactionId;
  const subscriptionKey = clientTransactionId && typeof clientTransactionId === 'string'
    ? clientTransactionId
    : `${ctx.userId}:${entitlement.product_identifier}`;

  const { skippedSandbox } = await activateRevenueCatSubscription({
    userId: ctx.userId,
    planSlug,
    subscriptionKey,
    store,
    environment,
    periodStart: subscription?.purchase_date ? new Date(subscription.purchase_date) : null,
    periodEnd: entitlement.expires_date ? new Date(entitlement.expires_date) : null,
  });

  const [freshUser] = await getDb().select({ plan: users.plan }).from(users).where(eq(users.id, ctx.userId)).limit(1);
  res.json({
    activated: !skippedSandbox,
    plan: freshUser?.plan ?? 'discover',
    ...(skippedSandbox ? { reason: 'sandbox_not_allowed' } : {}),
  });
}));

// GET /api/payments/billing-history — subscription charges the caller can download as invoices.
paymentsRouter.get('/billing-history', asyncRoute(async (req, res) => {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const db = getDb();
  const rows = await db
    .select({
      id: subscriptionRecords.id,
      planSlug: subscriptionRecords.plan_slug,
      status: subscriptionRecords.status,
      periodStart: subscriptionRecords.current_period_start,
      periodEnd: subscriptionRecords.current_period_end,
      createdAt: subscriptionRecords.created_at,
      discountAppliedInr: subscriptionRecords.discount_applied_inr,
      priceInr: plans.price_inr,
      planDisplayName: plans.display_name,
      zohoInvoiceNumber: subscriptionRecords.zoho_invoice_number,
    })
    .from(subscriptionRecords)
    .leftJoin(plans, eq(subscriptionRecords.plan_slug, plans.slug))
    .where(and(
      eq(subscriptionRecords.user_id, ctx.userId),
      // App Store / Google Play sandbox (test) purchases move no money and never
      // get an invoice, so they are not billing history. Razorpay rows carry no
      // environment (always real charges).
      or(isNull(subscriptionRecords.environment), ne(subscriptionRecords.environment, 'sandbox')),
    ))
    .orderBy(desc(subscriptionRecords.created_at));

  res.json({
    invoices: rows.map((row) => {
      const gross = row.priceInr ?? 0;
      const discount = row.discountAppliedInr ?? 0;
      const billedAt = row.periodStart ?? row.createdAt;
      return {
        id: row.id,
        invoiceNumber: `INV-${row.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`,
        // The real Zoho Books number, once the invoice exists — null before that
        // and for RevenueCat rows. Additive: `invoiceNumber` above is unchanged.
        zohoInvoiceNumber: row.zohoInvoiceNumber,
        planSlug: row.planSlug,
        planTag: toBaseTier(row.planSlug),
        planDisplayName: row.planDisplayName,
        status: row.status,
        date: billedAt ? billedAt.toISOString() : null,
        amountInr: Math.max(0, gross - discount),
        periodStart: row.periodStart?.toISOString() ?? null,
        periodEnd: row.periodEnd?.toISOString() ?? null,
      };
    }),
  });
}));

// GET /api/payments/billing-history/:id/invoice — the Zoho Books GST invoice PDF
// for one of the caller's own Razorpay charges. 404 if the record isn't theirs;
// 409 `invoice_not_available` if Zoho hasn't invoiced it (still in progress) or
// it's a RevenueCat record (no customer-facing invoice exists for those);
// 503 `service_unavailable` if Zoho can't serve an invoice that exists.
paymentsRouter.get('/billing-history/:id/invoice', createRateLimitMiddleware('invoice-download'), asyncRoute(async (req, res) => {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const recordId = req.params['id'];
  if (!z.string().uuid().safeParse(recordId).success) {
    res.status(400).json({ error: 'invalid_record_id' });
    return;
  }

  const db = getDb();
  const [row] = await db
    .select({
      provider: subscriptionRecords.provider,
      zohoInvoiceId: subscriptionRecords.zoho_invoice_id,
    })
    .from(subscriptionRecords)
    .where(and(eq(subscriptionRecords.id, recordId as string), eq(subscriptionRecords.user_id, ctx.userId)))
    .limit(1);
  if (!row) {
    res.status(404).json({ error: 'record_not_found' });
    return;
  }
  if (row.provider !== 'razorpay') {
    sendInvoiceNotAvailable(res, INVOICE_MESSAGE.noCustomerInvoice);
    return;
  }
  if (!row.zohoInvoiceId) {
    sendInvoiceNotAvailable(res, INVOICE_MESSAGE.pending);
    return;
  }

  try {
    sendInvoicePdf(res, `lyftrr-invoice-${recordId}.pdf`, await fetchInvoicePdf(row.zohoInvoiceId));
  } catch (err) {
    if (!(err instanceof ZohoUnavailableError)) throw err;
    sendInvoiceUnavailable(res);
  }
}));

// ---------------------------------------------------------------------------
// Admin endpoints — protected by Clerk JWT with privateMetadata.role === 'admin'
// Set role via Clerk dashboard: User → privateMetadata → { "role": "admin" }
// ---------------------------------------------------------------------------

// POST /api/payments/admin/promo-codes
// Creates a new promo code. At least one discount field is required.
// Body: { code, description?, discount_pct?, discount_flat_inr?, max_uses?, valid_from?, valid_until? }
paymentsRouter.post('/admin/promo-codes', asyncRoute(async (req, res) => {
  if (!await requireAdmin(req, res)) return;

  const {
    code,
    description,
    discount_pct,
    discount_flat_inr,
    max_uses,
    valid_from,
    valid_until,
  } = req.body as {
    code: string;
    description?: string;
    discount_pct?: number;
    discount_flat_inr?: number;
    max_uses?: number;
    valid_from?: string;
    valid_until?: string;
  };

  if (!code || (!discount_pct && !discount_flat_inr)) {
    res.status(400).json({ error: 'code and at least one of discount_pct or discount_flat_inr are required' });
    return;
  }

  const normalised = code.toUpperCase().trim();
  if (!/^[A-Z0-9_-]{2,32}$/.test(normalised)) {
    res.status(400).json({ error: 'code must be 2–32 chars, letters/digits/hyphens/underscores only' });
    return;
  }

  const db = getDb();
  try {
    const [promo] = await db
      .insert(promoCodes)
      .values({
        code:              normalised,
        description:       description ?? null,
        discount_pct:      discount_pct ?? null,
        discount_flat_inr: discount_flat_inr ?? null,
        max_uses:          max_uses ?? null,
        valid_from:        valid_from ? new Date(valid_from) : null,
        valid_until:       valid_until ? new Date(valid_until) : null,
        is_active:         true,
      })
      .returning();

    res.status(201).json({ ok: true, promo });
  } catch (err: unknown) {
    // Drizzle may wrap the pg error; check code at top level and inside cause
    const code = (err as { code?: string }).code
      ?? (err as { cause?: { code?: string } }).cause?.code;
    if (code === '23505') {
      res.status(409).json({ error: 'promo_code_already_exists' });
      return;
    }
    console.error('[payments] admin/promo-codes error', err);
    res.status(500).json({ error: 'internal_error' });
  }
}));

// GET /api/payments/admin/promo-codes
// Lists all promo codes (active and inactive).
paymentsRouter.get('/admin/promo-codes', asyncRoute(async (req, res) => {
  if (!await requireAdmin(req, res)) return;
  const db = getDb();
  const all = await db.select().from(promoCodes).orderBy(promoCodes.created_at);
  res.json({ promoCodes: all });
}));

// PATCH /api/payments/admin/promo-codes/:code/deactivate
// Soft-disables a promo code without deleting it.
paymentsRouter.patch('/admin/promo-codes/:code/deactivate', asyncRoute(async (req, res) => {
  if (!await requireAdmin(req, res)) return;
  const code = (req.params['code'] as string).toUpperCase();
  const db = getDb();
  const [updated] = await db
    .update(promoCodes)
    .set({ is_active: false })
    .where(eq(promoCodes.code, code))
    .returning({ code: promoCodes.code });

  if (!updated) {
    res.status(404).json({ error: 'promo_code_not_found' });
    return;
  }
  res.json({ ok: true, code: updated.code, is_active: false });
}));
