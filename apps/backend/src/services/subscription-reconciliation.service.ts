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
import { subscriptionRecords, users } from '../db/schema';
import { baseTier } from '../lib/plan-feature-copy';
import { config } from '../config';
import { PLAN_TIERS, planTierRank, type PlanTier } from '@lyftrr/constants';

type SubscriptionRecordRow = typeof subscriptionRecords.$inferSelect;

function isPlanTier(value: string): value is PlanTier {
  return (PLAN_TIERS as readonly string[]).includes(value);
}

/**
 * Whether an App Store / Google Play sandbox (test) purchase may grant real
 * entitlement to this user: either the whole environment allows sandbox
 * (REVENUECAT_ALLOW_SANDBOX — dev/staging only, never prod) or an admin has
 * flagged this specific account (users.sandbox_purchases_allowed — the App
 * Review demo account, internal QA). The only place this decision is made.
 */
export function sandboxPurchasesAllowedFor(user: { sandbox_purchases_allowed: boolean }): boolean {
  return config.REVENUECAT_ALLOW_SANDBOX || user.sandbox_purchases_allowed;
}

/**
 * THE entitlement rule — the single definition of "this subscription row
 * entitles its user right now", used by resolveEffectivePlan (which writes
 * users.plan) and by GET /api/payments/my-plan-status (what the apps read),
 * so the stored plan and what the apps show can never disagree.
 *
 *   - status must be 'active'. A cancelled-but-not-yet-expired subscription
 *     (Razorpay cancelled_at, RevenueCat CANCELLATION) is still 'active' and
 *     keeps counting until its period ends.
 *   - the paid period must not have ended. A row with no period end (Razorpay
 *     auto-pay) is ongoing; its own webhooks flip its status. Without this, a
 *     row whose period has passed — the app-verification row that RevenueCat's
 *     EXPIRATION never touches, or a late/out-of-order RENEWAL for a period
 *     that is already over — kept granting the tier forever.
 *   - a sandbox purchase counts only if sandboxPurchasesAllowedFor(user).
 *     Razorpay rows carry no environment (always real money).
 */
export function grantsEntitlement(
  row: Pick<SubscriptionRecordRow, 'status' | 'current_period_end' | 'environment'>,
  sandboxAllowed: boolean,
  now: Date,
): boolean {
  if (row.status !== 'active') return false;
  if (row.current_period_end && row.current_period_end.getTime() <= now.getTime()) return false;
  if (row.environment === 'sandbox' && !sandboxAllowed) return false;
  return true;
}

export interface EntitlementState {
  /** The tier users.plan should hold right now. */
  tier: PlanTier;
  /**
   * The row that grants `tier` (highest tier wins; among equals, the one
   * running longest), or null when nothing grants anything above Discover.
   */
  grantingRecord: SubscriptionRecordRow | null;
}

/** Later-ending period first; an open-ended (null) period outranks any dated one. */
function endsLater(a: SubscriptionRecordRow, b: SubscriptionRecordRow): boolean {
  if (!a.current_period_end) return Boolean(b.current_period_end);
  if (!b.current_period_end) return false;
  return a.current_period_end.getTime() > b.current_period_end.getTime();
}

/**
 * The user's real entitlement right now, derived fresh from every
 * subscription_records row (any provider) through grantsEntitlement.
 */
export async function resolveEntitlement(userId: string, now = new Date()): Promise<EntitlementState> {
  const db = getDb();
  const [user] = await db
    .select({ sandbox_purchases_allowed: users.sandbox_purchases_allowed })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const sandboxAllowed = user ? sandboxPurchasesAllowedFor(user) : false;

  const activeRows = await db
    .select()
    .from(subscriptionRecords)
    .where(and(
      eq(subscriptionRecords.user_id, userId),
      eq(subscriptionRecords.status, 'active'),
    ));

  let tier: PlanTier = 'discover';
  let grantingRecord: SubscriptionRecordRow | null = null;
  for (const row of activeRows) {
    if (!grantsEntitlement(row, sandboxAllowed, now)) continue;
    const rowTier = baseTier(row.plan_slug);
    if (!isPlanTier(rowTier)) continue; // defensive — plan_slug FK guarantees a real plan, but not necessarily a known tier shape
    const rank = planTierRank(rowTier);
    if (
      !grantingRecord ||
      rank > planTierRank(tier) ||
      (rank === planTierRank(tier) && endsLater(row, grantingRecord))
    ) {
      tier = rowTier;
      grantingRecord = row;
    }
  }
  return { tier, grantingRecord };
}

/**
 * The plan tier `users.plan` should hold for this user right now. Call this
 * — and write its result to `users.plan` — after every subscription state
 * change (activation, cancellation, expiration, sandbox-flag change) on
 * either rail, instead of writing the triggering event's own tier/downgrade
 * target directly. See grantsEntitlement for exactly which rows count.
 */
export async function resolveEffectivePlan(userId: string, now = new Date()): Promise<PlanTier> {
  return (await resolveEntitlement(userId, now)).tier;
}
