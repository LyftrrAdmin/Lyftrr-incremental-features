/**
 * Shared activation logic for RevenueCat entitlement sync — called from both
 * routes/webhooks/revenuecat.ts (server-to-server, source of truth for the
 * full lifecycle) and routes/payments.ts's POST /verify-revenuecat
 * (app-triggered, for instant post-purchase/restore UX). Kept in one place
 * per mobile-subscription-billing-backend-plan.md §3's note that these two
 * callers share almost all of their actual activation logic.
 */
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { plans, subscriptionRecords, users } from '../db/schema';
import { resolveEffectivePlan } from './subscription-reconciliation.service';
import { config } from '../config';

/** `plans.slug` for the plan mapped to this RevenueCat entitlement, or null if none is configured. */
export async function resolvePlanSlugForEntitlement(entitlementId: string | undefined | null): Promise<string | null> {
  if (!entitlementId) return null;
  const db = getDb();
  const [row] = await db
    .select({ slug: plans.slug })
    .from(plans)
    .where(eq(plans.revenuecat_entitlement_id, entitlementId))
    .limit(1);
  return row?.slug ?? null;
}

export interface ActivateRevenueCatSubscriptionParams {
  userId: string;
  planSlug: string;
  /** revenuecat_subscription_id — the stable per-subscription key (original_transaction_id where available). */
  subscriptionKey: string;
  store: 'app_store' | 'play_store' | null;
  environment: 'production' | 'sandbox';
  periodStart: Date | null;
  periodEnd: Date | null;
}

/**
 * Upserts the subscription_records row and, unless this is a sandbox event
 * on a backend not configured to allow sandbox (REVENUECAT_ALLOW_SANDBOX),
 * recomputes and writes the user's real effective plan across every rail.
 * Returns whether the sandbox gate skipped the entitlement write, so callers
 * can respond to the client honestly rather than claiming success.
 */
export async function activateRevenueCatSubscription(
  params: ActivateRevenueCatSubscriptionParams,
): Promise<{ skippedSandbox: boolean }> {
  const db = getDb();
  const values = {
    user_id: params.userId,
    plan_slug: params.planSlug,
    provider: 'revenuecat' as const,
    revenuecat_subscription_id: params.subscriptionKey,
    store: params.store,
    environment: params.environment,
    status: 'active' as const,
    current_period_start: params.periodStart,
    current_period_end: params.periodEnd,
    updated_at: new Date(),
  };

  await db
    .insert(subscriptionRecords)
    .values(values)
    .onConflictDoUpdate({
      target: subscriptionRecords.revenuecat_subscription_id,
      set: values,
    });

  const skippedSandbox = params.environment === 'sandbox' && !config.REVENUECAT_ALLOW_SANDBOX;
  if (!skippedSandbox) {
    const effectiveTier = await resolveEffectivePlan(params.userId);
    await db.update(users).set({ plan: effectiveTier, updated_at: new Date() }).where(eq(users.id, params.userId));
  }
  return { skippedSandbox };
}
