/**
 * Ends paid Razorpay periods when they run out.
 *
 * Plans are bought as one-time Razorpay orders: each purchase is a
 * subscription_records row with a fixed [current_period_start,
 * current_period_end) window, and nothing else ever takes the plan away
 * when that window closes (Razorpay sends no "ended" event for an order).
 * This sweep is that missing step. It runs on a short interval, so a user
 * keeps their tier for at most one interval past the paid end date.
 *
 * Each pass, for Razorpay rows only:
 *   1. active/queued rows whose period has fully passed  -> 'expired'
 *   2. queued rows whose period has now begun            -> 'active'
 *      (a stacked paid order — bought while another period was still
 *      running — has no other activator; referral free-month rows are left
 *      to their own delayed job in subscription-activation.worker.ts, which
 *      also writes their audit entry)
 *   3. every affected user's `users.plan` is recomputed through
 *      resolveEffectivePlan — never written directly — so a RevenueCat
 *      entitlement or another still-active row keeps counting.
 *
 * RevenueCat rows are excluded on purpose: that rail's own EXPIRATION
 * webhook decides when they end (grace periods, billing retries), and a
 * period-end guess here could cut off a user it is about to renew.
 * Auto-pay subscription rows carry no current_period_end, so they never
 * match either — their webhooks stay authoritative.
 *
 * Every write is a guarded UPDATE (status/period predicates in the WHERE),
 * so the sweep is idempotent and safe if two ticks ever overlap.
 */
import { and, eq, inArray, lt, lte, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { subscriptionRecords, users } from '../db/schema';
import { resolveEffectivePlan } from './subscription-reconciliation.service';

export interface SubscriptionExpirySweepResult {
  expired: number;
  activated: number;
  usersReconciled: number;
}

export async function runSubscriptionExpirySweep(now = new Date()): Promise<SubscriptionExpirySweepResult> {
  const db = getDb();

  const expiredRows = await db
    .update(subscriptionRecords)
    .set({ status: 'expired', updated_at: now })
    .where(and(
      eq(subscriptionRecords.provider, 'razorpay'),
      inArray(subscriptionRecords.status, ['active', 'queued']),
      lt(subscriptionRecords.current_period_end, now),
    ))
    .returning({ user_id: subscriptionRecords.user_id });

  const activatedRows = await db
    .update(subscriptionRecords)
    .set({ status: 'active', guarantee_start_at: now, updated_at: now })
    .where(and(
      eq(subscriptionRecords.provider, 'razorpay'),
      eq(subscriptionRecords.status, 'queued'),
      lte(subscriptionRecords.current_period_start, now),
      sql`NOT EXISTS (
        SELECT 1 FROM referral_rewards rr
        WHERE rr.applied_subscription_record_id = ${subscriptionRecords.id}
      )`,
    ))
    .returning({ user_id: subscriptionRecords.user_id });

  const affectedUserIds = new Set([...expiredRows, ...activatedRows].map((r) => r.user_id));
  for (const userId of affectedUserIds) {
    const effectiveTier = await resolveEffectivePlan(userId, now);
    await db.update(users).set({ plan: effectiveTier, updated_at: now }).where(eq(users.id, userId));
  }

  return {
    expired: expiredRows.length,
    activated: activatedRows.length,
    usersReconciled: affectedUserIds.size,
  };
}
