import { useEffect, useState } from 'react';
import { config } from '@/config';

export interface LivePlan {
  slug: string;
  display_name: string;
  price_inr: number;
  price_paise: number;
  /** Real DB column, set at creation from the admin form's "Billing Period"
   * field — the source of truth for monthly-vs-yearly grouping below, not
   * the slug string (which an admin's form selection has no enforced
   * relationship to). */
  billing_period: 'monthly' | 'yearly' | 'free';
  session_limit: number | null;
  features: string[];
  missing_features: string[];
  razorpay_plan_id: string | null;
  is_active: boolean;
}

export interface PlanCatalogEntry {
  /** Base tier — slug with '-monthly'/'-yearly' stripped (e.g. 'rise'). */
  tier: string;
  monthly?: LivePlan;
  yearly?: LivePlan;
  /** From whichever billing period is present — monthly and yearly rows for
   * the same tier always carry identical features (same convention gates use). */
  features: string[];
  /** Capabilities the next tier up has that this one doesn't — for a "what
   * you're missing" upsell. Empty for the top tier. Same monthly-preferred
   * convention as `features`. */
  missingFeatures: string[];
}

function baseTier(slug: string): string {
  return slug.replace(/-monthly$|-yearly$/, '');
}

function representativePrice(entry: { monthly?: LivePlan; yearly?: LivePlan }): number {
  if (entry.monthly) return entry.monthly.price_inr;
  if (entry.yearly) return Math.round(entry.yearly.price_inr / 12);
  return 0;
}

/**
 * Fetches GET /api/payments/plans (already filters is_active=true — see
 * routes/payments.ts) and groups the result into one entry per base tier.
 * A tier appears here ONLY if the API actually returned a row for it — no
 * tier is ever synthesized. This is what makes the pricing UI stop showing
 * a plan (e.g. Accelerate in PROD, where no active Razorpay plan/DB row
 * exists for it) that isn't really on sale.
 *
 * `error` is true when the fetch itself failed (backend down, network
 * blip) — callers should show a "couldn't load plans, retry" state rather
 * than silently rendering an empty grid in that case. `retry()` re-fires
 * the fetch.
 */
export function usePlanCatalog(): {
  entries: PlanCatalogEntry[];
  isLoading: boolean;
  error: boolean;
  retry: () => void;
} {
  const [entries, setEntries] = useState<PlanCatalogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`${config.NEXT_PUBLIC_API_URL}/api/payments/plans`)
      .then((r) => (r.ok ? (r.json() as Promise<{ plans: LivePlan[] }>) : Promise.reject()))
      .then(({ plans }) => {
        if (cancelled) return;
        const byTier = new Map<string, PlanCatalogEntry>();
        for (const plan of plans) {
          const tier = baseTier(plan.slug);
          const existing = byTier.get(tier) ?? { tier, features: [], missingFeatures: [] };
          if (plan.billing_period === 'yearly') existing.yearly = plan;
          else existing.monthly = plan;
          // Prefer monthly's features (same convention the price/CTA logic
          // already uses) — recomputed from final state each time, so
          // processing order never decides the winner. Falls back to
          // yearly's only when there's no monthly row at all. The two are
          // expected to carry identical data, but one being briefly out of
          // sync (e.g. a stale seed) must never silently blank out the other.
          existing.features = existing.monthly?.features ?? existing.yearly?.features ?? [];
          existing.missingFeatures = existing.monthly?.missing_features ?? existing.yearly?.missing_features ?? [];
          byTier.set(tier, existing);
        }
        setEntries(Array.from(byTier.values()).sort((a, b) => representativePrice(a) - representativePrice(b)));
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [retryToken]);

  // Reset happens here (an event handler), not synchronously inside the
  // effect body, per react-hooks/set-state-in-effect — the effect's own
  // setState calls only ever happen inside the fetch's async callbacks.
  function retry() {
    setIsLoading(true);
    setError(false);
    setRetryToken((t) => t + 1);
  }

  return { entries, isLoading, error, retry };
}
