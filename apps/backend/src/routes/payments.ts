import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { config } from '../config';
import { getDb } from '../db';
import { plans, subscriptionRecords, users } from '../db/schema';
import { getRazorpay } from '../lib/razorpay';
import { getRedisClient } from '../lib/redis';
import { businessLogger } from '../lib/business-log';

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

    // Merge: use Razorpay amount when available, fall back to DB price
    const merged = dbPlans.map((plan) => {
      const rzpPlan = plan.razorpay_plan_id ? rzpPlansById.get(plan.razorpay_plan_id) : null;
      return {
        slug:             plan.slug,
        display_name:     plan.display_name,
        price_inr:        rzpPlan ? Math.round(rzpPlan.item.amount / 100) : plan.price_inr,
        price_paise:      rzpPlan ? rzpPlan.item.amount : plan.price_inr * 100,
        session_limit:    plan.session_limit,
        features:         plan.features,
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

// POST /api/payments/invalidate-plans-cache
// Call this after updating plans in Razorpay to bust the 1-hour cache.
paymentsRouter.post('/invalidate-plans-cache', async (_req, res) => {
  try {
    await getRedisClient().del(PLANS_CACHE_KEY);
    res.json({ ok: true });
  } catch (err) {
    console.error('[payments] invalidate-cache error', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

// POST /api/payments/create-subscription
// Creates a Razorpay subscription for a paid plan and records intent in DB.
// Discover plan is free — no Razorpay call needed.
paymentsRouter.post('/create-subscription', async (req, res) => {
  const { userId, planSlug } = req.body as { userId: string; planSlug: string };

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

  const [user] = await db.select().from(users).where(eq(users.clerk_id, userId));
  if (!user) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }

  try {
    const rzp = getRazorpay();

    // annual plans bill once; monthly plans bill for 12 cycles
    const isAnnual = planSlug.endsWith('-yearly');
    const total_count = isAnnual ? 1 : 12;

    const subscription = await rzp.subscriptions.create({
      plan_id: plan.razorpay_plan_id,
      total_count,
      quantity: 1,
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
      })
      .returning({ id: subscriptionRecords.id });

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
});
