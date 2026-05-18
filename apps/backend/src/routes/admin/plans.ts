import { Router } from 'express';
import { eq, asc } from 'drizzle-orm';
import { getDb } from '../../db';
import { plans } from '../../db/schema/plans';
import { getRazorpay } from '../../lib/razorpay';
import { requireAdmin } from '../../lib/require-admin';

export const adminPlansRouter = Router();

type DbPlan = typeof plans.$inferSelect;

function billingPeriod(slug: string): string {
  if (slug.endsWith('-yearly')) return 'yearly';
  if (slug.endsWith('-monthly')) return 'monthly';
  return 'free';
}

// GET /api/admin/plans
// Returns all plans (active and inactive), ordered by slug.
adminPlansRouter.get('/', async (req, res) => {
  if (!await requireAdmin(req, res)) return;

  try {
    const db = getDb();
    const rows: DbPlan[] = await db.select().from(plans).orderBy(asc(plans.slug));
    const result = rows.map((p) => ({ ...p, billing_period: billingPeriod(p.slug) }));
    res.json({ plans: result });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// POST /api/admin/plans
// Creates a new plan in Razorpay and upserts to DB.
// Body: { slug, name, description?, amount_inr, period, interval?, session_limit?, features? }
adminPlansRouter.post('/', async (req, res) => {
  if (!await requireAdmin(req, res)) return;

  const {
    slug,
    name,
    description,
    amount_inr,
    period,
    interval: planInterval,
    session_limit,
    features,
  } = req.body as {
    slug?: string;
    name?: string;
    description?: string;
    amount_inr?: number;
    period?: string;
    interval?: number;
    session_limit?: number | null;
    features?: string[];
  };

  if (!slug || !name || amount_inr === undefined || !period) {
    res.status(400).json({ error: 'validation_error', message: 'slug, name, amount_inr, and period are required' });
    return;
  }
  if (typeof amount_inr !== 'number' || amount_inr <= 0) {
    res.status(400).json({ error: 'validation_error', message: 'amount_inr must be a positive number' });
    return;
  }
  if (period !== 'monthly' && period !== 'yearly') {
    res.status(400).json({ error: 'validation_error', message: 'period must be "monthly" or "yearly"' });
    return;
  }

  let razorpayPlanId: string;
  try {
    const rzp = getRazorpay();
    const rzpPlan = await (rzp.plans as any).create({
      period,
      interval: planInterval ?? 1,
      item: {
        name,
        description: description ?? '',
        amount: amount_inr * 100, // paise
        currency: 'INR',
      },
      notes: {
        slug,
        session_limit: session_limit === null ? 'unlimited' : String(session_limit ?? ''),
      },
    });
    razorpayPlanId = rzpPlan.id as string;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(502).json({ error: 'razorpay_error', message });
    return;
  }

  try {
    const db = getDb();
    const [row] = await db
      .insert(plans)
      .values({
        slug,
        display_name: name,
        price_inr: amount_inr,
        session_limit: session_limit ?? null,
        features: features ?? [],
        razorpay_plan_id: razorpayPlanId,
        is_active: true,
      })
      .onConflictDoUpdate({
        target: plans.slug,
        set: {
          display_name: name,
          price_inr: amount_inr,
          session_limit: session_limit ?? null,
          features: features ?? [],
          razorpay_plan_id: razorpayPlanId,
          is_active: true,
        },
      })
      .returning();

    res.status(201).json({ plan: { ...row, billing_period: billingPeriod(row!.slug) } });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// PATCH /api/admin/plans/:slug/deactivate
// Sets is_active = false for the given slug.
adminPlansRouter.patch('/:slug/deactivate', async (req, res) => {
  if (!await requireAdmin(req, res)) return;

  const { slug } = req.params;

  try {
    const db = getDb();
    const result = await db
      .update(plans)
      .set({ is_active: false })
      .where(eq(plans.slug, slug))
      .returning({ slug: plans.slug });

    if (result.length === 0) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});
