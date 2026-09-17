/**
 * Cross-provider entitlement resolution — the piece
 * mobile-subscription-billing-backend-plan.md §5 flags as a product
 * decision, not an engineering default. Now that a second rail
 * (RevenueCat/mobile) exists alongside Razorpay/web, no webhook handler may
 * write `users.plan` directly from its own event anymore — a user could hold
 * an active subscription on the other rail that a naive write would
 * clobber. Every write funnels through here instead, so there is exactly one
 * place that decides what `users.plan` should be.
 *
 * DEFAULT POLICY (documented here because it is a product call, not
 * something obviously "correct" — flagged to product/SA per §5, not yet
 * formally confirmed):
 *   - A user MAY hold active subscriptions on both rails at once. Nothing
 *     blocks a second purchase client-side or server-side.
 *   - The HIGHEST tier among all currently-active rows wins (Accelerate >
 *     Rise > Discover), regardless of which rail granted it or which was
 *     activated more recently.
 *   - Proration/refunding a redundant second purchase is NOT handled here —
 *     out of scope until product decides whether that should happen at all.
 * If product decides differently (most-recently-activated wins, or
 * one rail should be blocked once the other is active), this is the only
 * function that needs to change — every caller already treats its result as
 * the single source of truth.
 */
import { eq, and } from 'drizzle-orm';
import { getDb } from '../db';
import { subscriptionRecords } from '../db/schema';
import { baseTier } from '../lib/plan-feature-copy';
import { PLAN_TIERS, planTierRank, type PlanTier } from '@lyftrr/constants';

function isPlanTier(value: string): value is PlanTier {
  return (PLAN_TIERS as readonly string[]).includes(value);
}

/**
 * The plan tier `users.plan` should hold for this user right now, derived
 * fresh from every currently-active `subscription_records` row (any
 * provider) rather than trusted from a single event. Call this — and write
 * its result to `users.plan` — after every subscription state change
 * (activation, cancellation, expiration) on either rail, instead of writing
 * the triggering event's own tier/downgrade target directly.
 *
 * "Currently active" here means `status = 'active'` — this intentionally
 * does NOT additionally check `current_period_end > now`: a cancelled-but-
 * not-yet-expired subscription (Razorpay `cancelled_at` set, or a RevenueCat
 * CANCELLATION event) must keep entitling the user until expiry, and both
 * rails' handlers are responsible for only flipping status away from
 * 'active' when the row should stop counting (Razorpay already does this at
 * cancellation time today — see the note on that behavior in
 * routes/webhooks/razorpay.ts; RevenueCat's handler defers the status flip
 * to its EXPIRATION event, matching the plan doc's §2 event table).
 */
export async function resolveEffectivePlan(userId: string): Promise<PlanTier> {
  const db = getDb();
  const activeRows = await db
    .select({ plan_slug: subscriptionRecords.plan_slug })
    .from(subscriptionRecords)
    .where(and(
      eq(subscriptionRecords.user_id, userId),
      eq(subscriptionRecords.status, 'active'),
    ));

  let best: PlanTier = 'discover';
  for (const row of activeRows) {
    const tier = baseTier(row.plan_slug);
    if (!isPlanTier(tier)) continue; // defensive — plan_slug FK guarantees a real plan, but not necessarily a known tier shape
    if (planTierRank(tier) > planTierRank(best)) {
      best = tier;
    }
  }
  return best;
}
