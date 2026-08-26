'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth, useUser } from '@clerk/nextjs';
import { planTierPresentation } from '@/config/pricing';
import { usePlanCatalog, type PlanCatalogEntry } from '@/hooks/usePlanCatalog';
import { RISE_HOME_URL } from '@/lib/auth-redirect';
import {
  createOrder,
  openOrderCheckout,
  verifyPayment,
  fetchMyPlanStatus,
  PlanStatus,
} from '@/lib/razorpay-checkout';

type DisplayTier = PlanCatalogEntry & ReturnType<typeof planTierPresentation>;

// Which tiers exist, their prices, and their features come from
// usePlanCatalog (GET /api/payments/plans) — presentation copy is attached
// from the small static map, never a hardcoded tier list.
function useDisplayTiers(): {
  tiers: DisplayTier[];
  isPriceLoading: boolean;
  catalogError: boolean;
  retryCatalog: () => void;
} {
  const { entries, isLoading, error, retry } = usePlanCatalog();
  const tiers = entries.map((entry) => ({ ...entry, ...planTierPresentation(entry.tier) }));
  return { tiers, isPriceLoading: isLoading, catalogError: error, retryCatalog: retry };
}

function fmt(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function baseTier(slug: string) {
  return slug.replace(/-monthly$|-yearly$/, '');
}

function PricingPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const [isAnnual, setIsAnnual] = useState(false);
  const { tiers, isPriceLoading, catalogError, retryCatalog } = useDisplayTiers();
  const [payingTier, setPayingTier] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [planStatus, setPlanStatus] = useState<PlanStatus | null>(null);
  const [stackedInfo, setStackedInfo] = useState<{ activeUntil: string; startsOn: string; endsOn: string; planSlug: string } | null>(null);

  const returnTo = searchParams.get('returnTo') ?? '';

  // Load current plan status for signed-in users
  useEffect(() => {
    if (!isSignedIn) return;
    getToken().then(token => {
      if (!token) return;
      fetchMyPlanStatus(token).then(setPlanStatus).catch(() => {});
    }).catch(() => {});
  }, [isSignedIn, getToken]);

  async function handleCta(tierId: string) {
    if (tierId === 'discover') {
      router.push(returnTo || RISE_HOME_URL);
      return;
    }
    const slug = isAnnual ? `${tierId}-yearly` : `${tierId}-monthly`;
    if (!isSignedIn) {
      router.push(`/sign-in?redirect=/pricing${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`);
      return;
    }
    if (!user) return;
    setPayingTier(tierId);
    setPayError(null);
    setStackedInfo(null);
    try {
      const token = await getToken();
      if (!token) { setPayError('Session expired — please sign in again.'); setPayingTier(null); return; }
      const orderResult = await createOrder(slug, token);
      const { orderId, planDisplayName, priceInr, activeUntil, stackedPeriodStart, stackedPeriodEnd } = orderResult;
      await openOrderCheckout({
        orderId,
        amountPaise: priceInr * 100,
        planDisplayName,
        userName: user.fullName ?? '',
        userEmail: user.primaryEmailAddress?.emailAddress ?? '',
        onSuccess: async (response) => {
          try {
            const result = await verifyPayment(
              response.razorpay_order_id!,
              response.razorpay_payment_id,
              response.razorpay_signature,
            );
            if (result.isStacked) {
              setStackedInfo({
                activeUntil: activeUntil ?? result.activeUntil ?? '',
                startsOn: stackedPeriodStart ?? result.stackedPeriodStart ?? '',
                endsOn: stackedPeriodEnd ?? result.stackedPeriodEnd ?? '',
                planSlug: result.planSlug,
              });
              setPayingTier(null);
              // Refresh plan status
              if (token) fetchMyPlanStatus(token).then(setPlanStatus).catch(() => {});
            } else {
              router.push(returnTo || RISE_HOME_URL);
            }
          } catch {
            setPayError('Payment succeeded but activation failed. Please contact support.');
            setPayingTier(null);
          }
        },
        onDismiss: () => {
          setPayingTier(null);
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Payment failed. Please try again.';
      setPayError(msg);
      setPayingTier(null);
    }
  }

  function getCtaLabel(tierId: string): string {
    if (payingTier === tierId) return 'Opening payment…';
    if (!planStatus || tierId === 'discover') return tiers.find(t => t.tier === tierId)?.ctaLabel ?? '';
    const activeTier = planStatus.active ? baseTier(planStatus.active.planSlug) : null;
    const queuedTier = planStatus.queued ? baseTier(planStatus.queued.planSlug) : null;
    if (activeTier === tierId && queuedTier === tierId) return 'Renew Again';
    if (activeTier === tierId) return 'Renew / Extend';
    if (queuedTier === tierId) return 'Already Queued';
    return tiers.find(t => t.tier === tierId)?.ctaLabel ?? '';
  }

  function isCtaDisabled(tierId: string, isFree: boolean, priceReady: boolean): boolean {
    if (!isFree && (!priceReady || payingTier === tierId)) return true;
    if (planStatus?.queued && baseTier(planStatus.queued.planSlug) === tierId) return true;
    return false;
  }

  return (
    <div className="min-h-screen bg-base px-6 py-12">
      <div className="mx-auto max-w-5xl">
        <div className="text-center mb-10">
          <h1 className="text-3xl font-extrabold text-white mb-2">Choose Your Plan</h1>
          <p className="text-sm text-zinc-400">
            Start free. Upgrade when you&apos;re ready to go deeper on your trajectory.
          </p>
        </div>

        {/* Current plan status banner */}
        {planStatus?.active && (
          <div className="mb-8 mx-auto max-w-2xl rounded-xl border border-accent-cyan/20 bg-accent-cyan/5 px-5 py-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-accent-cyan mb-0.5">Current Plan</p>
                <p className="text-sm text-white font-semibold capitalize">{baseTier(planStatus.active.planSlug)}</p>
                <p className="text-xs text-zinc-400">Active until {fmt(planStatus.active.periodEnd)}</p>
              </div>
              {planStatus.queued && (
                <div className="sm:text-right">
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-0.5">Queued Renewal</p>
                  <p className="text-sm text-white font-semibold capitalize">{baseTier(planStatus.queued.planSlug)}</p>
                  <p className="text-xs text-zinc-400">{fmt(planStatus.queued.periodStart)} → {fmt(planStatus.queued.periodEnd)}</p>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-center gap-4 mb-10">
          <button
            onClick={() => setIsAnnual(false)}
            className={[
              'text-sm font-semibold transition-colors',
              !isAnnual ? 'text-white' : 'text-zinc-500 hover:text-white',
            ].join(' ')}
          >
            Monthly
          </button>
          <button
            onClick={() => setIsAnnual(v => !v)}
            className={[
              'relative h-6 w-11 overflow-hidden rounded-full transition-colors',
              isAnnual ? 'bg-accent-cyan' : 'bg-zinc-700',
            ].join(' ')}
            role="switch"
            aria-checked={isAnnual}
          >
            <span
              className={[
                'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200',
                isAnnual ? 'left-[22px]' : 'left-0.5',
              ].join(' ')}
            />
          </button>
          <button
            onClick={() => setIsAnnual(true)}
            className={[
              'flex items-center gap-2 text-sm font-semibold transition-colors',
              isAnnual ? 'text-white' : 'text-zinc-500 hover:text-white',
            ].join(' ')}
          >
            Annual
            <span className="rounded-md bg-accent-cyan/20 px-2 py-0.5 text-xs font-bold text-accent-cyan">
              −20%
            </span>
          </button>
        </div>

        {!isPriceLoading && catalogError && tiers.length === 0 ? (
          <div className="mx-auto max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center">
            <p className="mb-4 text-sm text-zinc-400">Couldn&apos;t load plans right now.</p>
            <button
              onClick={retryCatalog}
              className="rounded-xl border border-zinc-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:border-zinc-500"
            >
              Retry
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          {tiers.map((tier) => {
            const activePlan = (isAnnual ? tier.yearly : tier.monthly) ?? tier.monthly ?? tier.yearly;
            const price = activePlan?.price_inr ?? null;
            const monthlyEquiv = isAnnual && tier.yearly ? Math.round(tier.yearly.price_inr / 12) : price;
            const isFree = (tier.monthly?.price_inr ?? tier.yearly?.price_inr ?? 0) === 0;
            const priceReady = !isPriceLoading && price !== null;
            const displayName = tier.tier.charAt(0).toUpperCase() + tier.tier.slice(1);

            const borderClass =
              tier.tier === 'rise'
                ? 'border-accent-cyan shadow-[0_0_32px_rgba(78,205,196,0.12)]'
                : tier.tier === 'accelerate'
                ? 'border-amber-400/50'
                : 'border-zinc-800';

            return (
              <div
                key={tier.tier}
                className={[
                  'relative flex flex-col bg-zinc-900 border rounded-2xl p-7 transition-all duration-300 hover:-translate-y-0.5',
                  borderClass,
                ].join(' ')}
              >
                {tier.isFeatured && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                    <span className="rounded-md bg-accent-cyan px-3 py-1 text-xs font-bold text-zinc-900">
                      MOST POPULAR
                    </span>
                  </div>
                )}

                <div className="mb-5">
                  <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-400">
                    {displayName}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-500">{tier.tagline}</p>
                </div>

                <div className="mb-6">
                  {isFree ? (
                    <div>
                      <span className="text-4xl font-extrabold text-white">₹0</span>
                      <span className="ml-2 text-sm text-zinc-500">/ Forever</span>
                    </div>
                  ) : priceReady ? (
                    <div>
                      {isAnnual && tier.yearly && (
                        <p className="mb-1 text-xs text-zinc-600 line-through">
                          ₹{tier.monthly?.price_inr}/mo
                        </p>
                      )}
                      <div className="flex items-end gap-1">
                        <span className="text-4xl font-extrabold text-white">
                          ₹{isAnnual ? monthlyEquiv : price}
                        </span>
                        <span className="mb-1.5 text-sm text-zinc-500">/month</span>
                      </div>
                      {isAnnual && tier.yearly && (
                        <p className="mt-1 text-xs text-accent-cyan">
                          Billed ₹{tier.yearly.price_inr}/year
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="h-10 w-28 animate-pulse rounded-lg bg-zinc-700" />
                      <div className="h-3 w-20 animate-pulse rounded bg-zinc-700" />
                    </div>
                  )}
                </div>

                <ul className="mb-8 flex-1 space-y-3">
                  {tier.features.map(h => (
                    <li key={h} className="flex items-start gap-2.5 text-sm">
                      <span className="mt-0.5 shrink-0 text-accent-cyan">✓</span>
                      <span className="text-zinc-400">{h}</span>
                    </li>
                  ))}
                </ul>

                <button
                  onClick={() => void handleCta(tier.tier)}
                  disabled={isCtaDisabled(tier.tier, isFree, priceReady)}
                  className={[
                    'w-full rounded-xl py-3 text-sm font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                    tier.ctaVariant === 'brand'
                      ? 'bg-accent-cyan text-zinc-900 hover:opacity-90'
                      : tier.ctaVariant === 'gold'
                      ? 'bg-amber-400 text-zinc-900 hover:opacity-90'
                      : 'border border-zinc-700 text-white hover:border-zinc-500',
                  ].join(' ')}
                >
                  {getCtaLabel(tier.tier)}
                </button>
              </div>
            );
          })}
        </div>
        )}

        {/* Stacked payment confirmation banner */}
        {stackedInfo && (
          <div className="mt-8 mx-auto max-w-2xl rounded-xl border border-amber-400/30 bg-amber-400/5 px-5 py-5">
            <p className="text-sm font-bold text-amber-400 mb-1">Renewal queued successfully</p>
            <p className="text-sm text-zinc-300">
              Your current plan stays active until <span className="text-white font-semibold">{fmt(stackedInfo.activeUntil)}</span>.
              Your next <span className="text-white font-semibold capitalize">{baseTier(stackedInfo.planSlug)}</span> period
              starts on <span className="text-white font-semibold">{fmt(stackedInfo.startsOn)}</span> and
              runs until <span className="text-white font-semibold">{fmt(stackedInfo.endsOn)}</span>.
            </p>
            <button
              onClick={() => router.push(returnTo || RISE_HOME_URL)}
              className="mt-3 text-xs text-accent-cyan hover:underline"
            >
              Back to dashboard →
            </button>
          </div>
        )}

        {payError && (
          <div className="mt-6 mx-auto max-w-md rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-center">
            <p className="text-xs text-red-400">{payError}</p>
          </div>
        )}

        <div className="mt-8 flex flex-col items-center gap-2">
          <p className="text-xs text-zinc-500 flex items-center gap-2">
            <span>↩</span>
            <span>30-day money-back guarantee on all paid plans</span>
          </p>
          <button
            onClick={() => {}}
            className="text-xs text-zinc-600 hover:text-zinc-400 underline underline-offset-2 transition-colors"
          >
            Compare all features in detail
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense>
      <PricingPageInner />
    </Suspense>
  );
}
