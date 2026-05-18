import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { config } from '../config';
import { getDb } from '../db';
import { plans, subscriptionRecords, users } from '../db/schema';
import { businessLogger } from '../lib/business-log';

export const paymentsRouter = Router();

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

  const plan = await db.select().from(plans).where(eq(plans.slug, planSlug));
  if (!plan[0]) {
    res.status(404).json({ error: 'plan_not_found' });
    return;
  }

  if (!plan[0].razorpay_plan_id) {
    res.status(503).json({ error: 'razorpay_plan_not_configured' });
    return;
  }

  const user = await db.select().from(users).where(eq(users.id, userId));
  if (!user[0]) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }

  if (!config.RAZORPAY_KEY_ID || !config.RAZORPAY_KEY_SECRET) {
    res.status(503).json({ error: 'payment_not_configured' });
    return;
  }

  try {
    // Create subscription via Razorpay REST API
    const Razorpay = (await import('razorpay')).default;
    const rzp = new Razorpay({
      key_id: config.RAZORPAY_KEY_ID,
      key_secret: config.RAZORPAY_KEY_SECRET,
    });

    const subscription = await rzp.subscriptions.create({
      plan_id: plan[0].razorpay_plan_id,
      total_count: 12,
      quantity: 1,
      notes: {
        user_id: userId,
        plan_slug: planSlug,
        user_email: user[0].email,
      },
    });

    // Record subscription intent in DB
    const record = await db
      .insert(subscriptionRecords)
      .values({
        user_id: userId,
        plan_slug: planSlug,
        razorpay_subscription_id: subscription.id,
        status: 'created',
      })
      .returning({ id: subscriptionRecords.id });

    res.json({
      subscriptionId: subscription.id,
      recordId: record[0].id,
      razorpayKeyId: config.RAZORPAY_KEY_ID,
      planDisplayName: plan[0].display_name,
      priceInr: plan[0].price_inr,
    });
    businessLogger(req)?.info({
      event: 'payments.subscription_intent_created',
      planSlug,
      userId,
      subscriptionId: subscription.id,
      subscriptionRecordId: record[0].id,
    });
  } catch (err) {
    console.error('[payments] create-subscription error', err);
    res.status(500).json({ error: 'subscription_creation_failed' });
  }
});

// GET /api/payments/plans
// Returns active plans from DB — used by the pricing section.
paymentsRouter.get('/plans', async (_req, res) => {
  const db = getDb();
  const activePlans = await db
    .select()
    .from(plans)
    .where(eq(plans.is_active, true));
  res.json({ plans: activePlans });
});
