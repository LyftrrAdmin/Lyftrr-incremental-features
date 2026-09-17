import { Router } from 'express';
import { eq, asc } from 'drizzle-orm';
import { getDb } from '../../db';
import { plans, type PlanGateFlags } from '../../db/schema/plans';
import { getRazorpay } from '../../lib/razorpay';
import { requireAdmin } from '../../lib/require-admin';
import { invalidatePlanFeaturesCache } from '../../lib/plan-features';
import { deriveFeatureBullets } from '../../lib/plan-feature-copy';

export const adminPlansRouter = Router();

type DbPlan = typeof plans.$inferSelect;

// `features` in every response below is overridden with the same computed
// value GET /api/payments/plans serves — a read-only preview of the real
// pricing-page copy, not the (vestigial) stored column. `marketing_extras`
// passes through raw and is the only part of this an admin can actually
// edit; everything else in `features` comes from `gates`/quotas instead.
// `billing_period` is now the real stored column (set at creation from this
// same form's "Billing Period" field) — no longer re-derived from `slug`.
function toAdminPlanView(p: DbPlan) {
  return {
    ...p,
    features: deriveFeatureBullets(p.gates, {
      session_limit: p.session_limit,
      refinement_limit: p.refinement_limit,
      pulse_insights_per_week: p.pulse_insights_per_week,
    }),
  };
}

// POST /api/admin/plans/purge-cache
// Manually busts the plan-features/payments-plans Redis cache — for when an
// admin wants a change (or a direct DB/seed-script edit) live immediately
// instead of waiting out the 1-hour TTL. Placed before GET '/' so the
// literal path 'purge-cache' is never swallowed by a future param route.
adminPlansRouter.post('/purge-cache', async (req, res) => {
  if (!await requireAdmin(req, res)) return;

  try {
    await invalidatePlanFeaturesCache();
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// GET /api/admin/plans
// Returns all plans (active and inactive), ordered by slug.
adminPlansRouter.get('/', async (req, res) => {
  if (!await requireAdmin(req, res)) return;

  try {
    const db = getDb();
    const rows: DbPlan[] = await db.select().from(plans).orderBy(asc(plans.slug));
    res.json({ plans: rows.map(toAdminPlanView) });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// POST /api/admin/plans
// Creates a new plan in Razorpay and upserts to DB.
// Body: { slug, name, description?, amount_inr, period, interval?, session_limit?, marketing_extras?,
//         gates?, refinement_limit?, refinement_cooldown_days?, pulse_insights_per_week? }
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
    marketing_extras,
    gates,
    refinement_limit,
    refinement_cooldown_days,
    pulse_insights_per_week,
    revenuecat_entitlement_id,
  } = req.body as {
    slug?: string;
    name?: string;
    description?: string;
    amount_inr?: number;
    period?: string;
    interval?: number;
    session_limit?: number | null;
    marketing_extras?: string[];
    gates?: PlanGateFlags;
    refinement_limit?: number | null;
    refinement_cooldown_days?: number;
    pulse_insights_per_week?: number | null;
    revenuecat_entitlement_id?: string | null;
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
        billing_period: period,
        session_limit: session_limit ?? null,
        marketing_extras: marketing_extras ?? [],
        gates: gates ?? undefined, // omit -> schema default (all-false) applies
        refinement_limit: refinement_limit ?? null,
        refinement_cooldown_days: refinement_cooldown_days ?? 0,
        pulse_insights_per_week: pulse_insights_per_week ?? null,
        razorpay_plan_id: razorpayPlanId,
        revenuecat_entitlement_id: revenuecat_entitlement_id ?? null,
        is_active: true,
      })
      .onConflictDoUpdate({
        target: plans.slug,
        set: {
          display_name: name,
          price_inr: amount_inr,
          billing_period: period,
          session_limit: session_limit ?? null,
          marketing_extras: marketing_extras ?? [],
          ...(gates ? { gates } : {}),
          refinement_limit: refinement_limit ?? null,
          refinement_cooldown_days: refinement_cooldown_days ?? 0,
          pulse_insights_per_week: pulse_insights_per_week ?? null,
          razorpay_plan_id: razorpayPlanId,
          ...(revenuecat_entitlement_id !== undefined ? { revenuecat_entitlement_id } : {}),
          is_active: true,
        },
      })
      .returning();

    await invalidatePlanFeaturesCache();
    res.status(201).json({ plan: toAdminPlanView(row!) });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// PATCH /api/admin/plans/:slug
// Directly edits an existing plan's gates/quotas/copy without touching
// Razorpay — this is the actual "change a feature flag without a deploy"
// endpoint the whole plan-features design exists for. All fields optional;
// only provided ones are updated. Invalidates the plan-features cache so the
// change is live immediately, not after the 1-hour TTL.
adminPlansRouter.patch('/:slug', async (req, res) => {
  if (!await requireAdmin(req, res)) return;

  const { slug } = req.params;
  const {
    display_name,
    session_limit,
    marketing_extras,
    gates,
    refinement_limit,
    refinement_cooldown_days,
    pulse_insights_per_week,
    is_active,
    revenuecat_entitlement_id,
  } = req.body as {
    display_name?: string;
    session_limit?: number | null;
    marketing_extras?: string[];
    gates?: Partial<PlanGateFlags>;
    refinement_limit?: number | null;
    refinement_cooldown_days?: number;
    pulse_insights_per_week?: number | null;
    is_active?: boolean;
    revenuecat_entitlement_id?: string | null;
  };

  try {
    const db = getDb();
    const [existing] = await db.select().from(plans).where(eq(plans.slug, slug));
    if (!existing) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const [row] = await db
      .update(plans)
      .set({
        ...(display_name !== undefined ? { display_name } : {}),
        ...(session_limit !== undefined ? { session_limit } : {}),
        ...(marketing_extras !== undefined ? { marketing_extras } : {}),
        // Merge, not replace — a partial {lifterBooking: true} shouldn't
        // silently reset every other gate on this plan to its default.
        ...(gates !== undefined ? { gates: { ...existing.gates, ...gates } } : {}),
        ...(refinement_limit !== undefined ? { refinement_limit } : {}),
        ...(refinement_cooldown_days !== undefined ? { refinement_cooldown_days } : {}),
        ...(pulse_insights_per_week !== undefined ? { pulse_insights_per_week } : {}),
        ...(is_active !== undefined ? { is_active } : {}),
        ...(revenuecat_entitlement_id !== undefined ? { revenuecat_entitlement_id } : {}),
      })
      .where(eq(plans.slug, slug))
      .returning();

    await invalidatePlanFeaturesCache();
    res.json({ plan: toAdminPlanView(row!) });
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

    await invalidatePlanFeaturesCache();
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});
