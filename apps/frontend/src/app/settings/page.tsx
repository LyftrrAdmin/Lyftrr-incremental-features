'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth, useUser } from '@/lib/clerk-react';
import { config } from '@/config';
import {
  createOrder,
  openOrderCheckout,
  verifyPayment,
  fetchMyPlanStatus,
  type PlanStatus,
} from '@/lib/razorpay-checkout';

type CompareFeature = { label: string; included: boolean };

const PLAN_FEATURES: Record<string, { included: string[]; locked: string[] }> = {
  discover: {
    included: [
      'Basic trajectory preview',
      '1 trajectory generation',
      'Limited skill mapping',
    ],
    locked: [
      'Milestone Tracking',
      'Career Value ROI',
      'Weekly Actions (AI)',
      'Pulse Insights',
      'Lifter Browsing',
      'Lifter Session Booking',
    ],
  },
  rise: {
    included: [
      'AI Trajectory (full)',
      'Milestone Tracking',
      'Career Value ROI',
      'Weekly Actions (AI)',
      'Pulse Insights (3/wk)',
      'Lifter Browsing',
    ],
    locked: [
      'Lifter Session Booking',
      'Unlimited Pulse Insights',
      'Community Access',
      'Priority AI Regen',
    ],
  },
  accelerate: {
    included: [
      'AI Trajectory (full)',
      'Milestone Tracking',
      'Career Value ROI',
      'Weekly Actions (AI)',
      'Unlimited Pulse Insights',
      'Lifter Browsing',
      'Lifter Session Booking',
      'Community Access',
      'Priority AI Regen',
      'Advanced Analytics',
    ],
    locked: [],
  },
};

const DISCOVER_FEATURES: CompareFeature[] = [
  { label: 'Basic trajectory preview', included: true },
  { label: '1 trajectory generation', included: true },
  { label: 'Limited skill mapping', included: true },
  { label: 'Milestone tracking', included: false },
  { label: 'Lifter browsing', included: false },
  { label: 'Pulse insights', included: false },
];

const RISE_FEATURES: CompareFeature[] = [
  { label: 'Full AI trajectory', included: true },
  { label: 'Milestone tracking + ROI', included: true },
  { label: 'Weekly AI actions', included: true },
  { label: 'Pulse insights (3/wk)', included: true },
  { label: 'Lifter browsing', included: true },
  { label: 'Session booking', included: false },
];

const ACCELERATE_FEATURES: CompareFeature[] = [
  { label: 'Everything in Rise', included: true },
  { label: 'Lifter session booking', included: true },
  { label: 'Community access', included: true },
  { label: 'Unlimited Pulse insights', included: true },
  { label: 'Priority AI regeneration', included: true },
  { label: 'Advanced analytics', included: true },
];

const PLAN_PRICES: Record<string, number> = {
  rise: 999,
  accelerate: 1999,
};

function fmtDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function baseTier(slug: string): string {
  return slug.replace(/-monthly$|-yearly$/, '');
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-accent-green" aria-hidden>
      <path
        fill="currentColor"
        d="M6.5 11.5L3 8l1-1 2.5 2.5L12 4l1 1-6.5 6.5z"
      />
    </svg>
  );
}

function GuaranteeCheckIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-accent-green" aria-hidden>
      <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <path
        fill="currentColor"
        d="M6.5 11.5L3 8l1-1 2.5 2.5L12 4l1 1-6.5 6.5z"
      />
    </svg>
  );
}

function LockedCheckboxIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-zinc-600" aria-hidden>
      <rect x="3" y="3" width="10" height="10" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

function FeatureDot({ included }: { included: boolean }) {
  return (
    <span
      className={[
        'mt-1.5 h-2 w-2 shrink-0 rounded-full',
        included ? 'bg-accent-green' : 'bg-divider',
      ].join(' ')}
      aria-hidden
    />
  );
}

function CompareFeatureList({ features }: { features: CompareFeature[] }) {
  return (
    <ul className="mb-6 flex-1 space-y-2.5">
      {features.map((f) => (
        <li key={f.label} className="flex items-start gap-2.5 text-sm">
          <FeatureDot included={f.included} />
          <span className={f.included ? 'text-text-secondary' : 'text-text-muted'}>{f.label}</span>
        </li>
      ))}
    </ul>
  );
}

function CurrentPlanBadge() {
  return (
    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-md bg-accent-cyan px-3 py-0.5 text-xs font-bold text-base">
      Current Plan
    </span>
  );
}

const neutralButtonClass =
  'w-fit rounded-lg border border-divider bg-surface px-6 py-2.5 text-sm font-semibold text-text-muted disabled:cursor-not-allowed';

export default function SubscriptionSettingsPage() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const [planStatus, setPlanStatus] = useState<PlanStatus | null>(null);
  const [livePrices, setLivePrices] = useState<Record<string, number>>(PLAN_PRICES);
  const [paying, setPaying] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [paySuccess, setPaySuccess] = useState(false);

  useEffect(() => {
    if (!isSignedIn) return;
    getToken()
      .then((token) => {
        if (!token) return;
        return fetchMyPlanStatus(token);
      })
      .then((status) => {
        if (status) setPlanStatus(status);
      })
      .catch(() => {});

    fetch(`${config.NEXT_PUBLIC_API_URL}/api/payments/plans`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: { plans: { slug: string; price_inr: number }[] }) => {
        const prices: Record<string, number> = { ...PLAN_PRICES };
        for (const plan of data.plans) {
          const tier = baseTier(plan.slug);
          if (plan.slug.endsWith('-monthly') && tier in prices) {
            prices[tier] = plan.price_inr;
          }
        }
        setLivePrices(prices);
      })
      .catch(() => {});
  }, [isSignedIn, getToken]);

  async function handleUpgrade(tier: string) {
    if (!isSignedIn || !user) return;
    setPaying(tier);
    setPayError(null);
    setPaySuccess(false);
    try {
      const token = await getToken();
      if (!token) { setPayError('Session expired — please sign in again.'); setPaying(null); return; }
      const slug = `${tier}-monthly`;
      const { orderId, planDisplayName, priceInr } = await createOrder(slug, token);
      await openOrderCheckout({
        orderId,
        amountPaise: priceInr * 100,
        planDisplayName,
        userName: user.fullName ?? '',
        userEmail: user.primaryEmailAddress?.emailAddress ?? '',
        onSuccess: async (response) => {
          try {
            await verifyPayment(
              response.razorpay_order_id!,
              response.razorpay_payment_id,
              response.razorpay_signature,
            );
            if (token) {
              const fresh = await fetchMyPlanStatus(token).catch(() => null);
              if (fresh) setPlanStatus(fresh);
            }
            setPaySuccess(true);
          } catch {
            setPayError('Payment verified but plan update is pending. Refresh in a moment.');
          } finally {
            setPaying(null);
          }
        },
        onDismiss: () => setPaying(null),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'checkout_failed';
      setPayError(msg === 'order_creation_failed' ? 'Could not create order. Please try again.' : 'Checkout failed. Please try again.');
      setPaying(null);
    }
  }

  if (!isLoaded) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">Sign in to manage your subscription.</p>
      </div>
    );
  }

  const currentTier = planStatus?.active
    ? baseTier(planStatus.active.planSlug)
    : planStatus?.plan ?? 'discover';
  const currentPlanLabel = currentTier.charAt(0).toUpperCase() + currentTier.slice(1);
  const nextBilling = planStatus?.active?.periodEnd ?? null;
  const queued = planStatus?.queued ?? null;
  const queuedTier = queued ? baseTier(queued.planSlug) : null;
  const queuedLabel = queuedTier ? queuedTier.charAt(0).toUpperCase() + queuedTier.slice(1) : null;
  const isDiscover = currentTier === 'discover';
  const isRise = currentTier === 'rise';
  const isAccelerate = currentTier === 'accelerate';
  const risePrice = livePrices.rise ?? 999;
  const acceleratePrice = livePrices.accelerate ?? 1999;
  const currentPrice = currentTier === 'accelerate' ? acceleratePrice : currentTier === 'rise' ? risePrice : 0;

  return (
    <div className="px-8 py-8">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold text-text-primary">Subscription</h1>
        <p className="mt-1 text-sm text-text-secondary">Manage your plan and billing</p>
      </header>

      {/* Current plan */}
      <section className="mb-10 rounded-card border border-cyan-edge bg-cyan-deep p-6">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-display text-xl font-bold text-text-primary">{currentPlanLabel} Plan</p>
            {currentPrice === 0 ? (
              <p className="mt-1 font-display text-3xl font-bold text-accent-cyan">Free</p>
            ) : (
              <p className="mt-1 font-display text-3xl font-bold">
                <span className="text-accent-cyan">Rs {currentPrice.toLocaleString('en-IN')}</span>
                <span className="text-sm font-normal text-text-muted">/month</span>
              </p>
            )}
          </div>
          {(nextBilling || queuedLabel) && (
            <div className="text-right text-sm text-text-muted">
              {nextBilling && <p>Next billing: {fmtDate(nextBilling)}</p>}
              {queuedLabel && (
                <p className="mt-1 text-accent-gold">
                  Switching to {queuedLabel} on {fmtDate(queued?.periodStart)}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div>
            <p className="mb-3 text-sm font-bold text-text-primary">Included Features</p>
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(PLAN_FEATURES[currentTier]?.included ?? []).map((feature) => (
                <li key={feature} className="flex items-center gap-2 text-sm text-accent-green">
                  <CheckIcon />
                  {feature}
                </li>
              ))}
            </ul>
          </div>
          {(PLAN_FEATURES[currentTier]?.locked ?? []).length > 0 && (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-text-primary">Locked Features</p>
                <Link href="/pricing" className="text-sm text-accent-gold hover:underline">
                  Upgrade to unlock
                </Link>
              </div>
              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(PLAN_FEATURES[currentTier]?.locked ?? []).map((feature) => (
                  <li key={feature} className="flex items-center gap-2 text-sm text-zinc-600">
                    <LockedCheckboxIcon />
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Compare plans */}
      <section className="mb-8">
        <h2 className="mb-5 font-display text-lg font-bold text-text-primary">Compare Plans</h2>

        {payError && (
          <p className="mb-4 text-sm text-red-400">{payError}</p>
        )}
        {paySuccess && (
          <p className="mb-4 text-sm text-accent-green">Plan upgraded successfully!</p>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Discover */}
          <div className="relative flex flex-col rounded-card border border-divider bg-elevated p-6">
            {isDiscover && <CurrentPlanBadge />}
            <p className="text-lg font-semibold text-text-muted">Discover</p>
            <p className="mt-4 font-display text-2xl font-bold text-text-muted">Free</p>
            <p className="mb-4 mt-1.5 text-sm text-text-muted">Forever</p>
            <CompareFeatureList features={DISCOVER_FEATURES} />
            <button type="button" disabled className={neutralButtonClass}>
              {isDiscover ? 'Your Plan' : 'Current users only'}
            </button>
          </div>

          {/* Rise */}
          <div className="relative flex flex-col rounded-card border border-accent-cyan bg-elevated p-6 shadow-[0_0_24px_rgba(78,205,196,0.1)]">
            {isRise && <CurrentPlanBadge />}
            <p className="text-lg font-semibold text-text-primary">Rise</p>
            <p className="mt-2 font-display text-2xl font-bold text-accent-cyan">
              Rs {risePrice.toLocaleString('en-IN')}
            </p>
            <p className="mb-4 mt-1.5 text-sm text-text-muted">per month</p>
            <CompareFeatureList features={RISE_FEATURES} />
            {isRise ? (
              <button type="button" disabled className={neutralButtonClass}>
                Your Plan
              </button>
            ) : isDiscover ? (
              <button
                type="button"
                disabled={paying !== null}
                onClick={() => void handleUpgrade('rise')}
                className="w-fit rounded-lg bg-accent-cyan px-6 py-2.5 text-sm font-bold text-base transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {paying === 'rise' ? 'Opening checkout…' : 'Upgrade to Rise'}
              </button>
            ) : (
              <button type="button" disabled className={neutralButtonClass}>
                Included in Accelerate
              </button>
            )}
          </div>

          {/* Accelerate */}
          <div className="relative flex flex-col rounded-card border border-accent-gold/50 bg-elevated p-6">
            {isAccelerate ? (
              <CurrentPlanBadge />
            ) : (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-md bg-accent-gold px-3 py-0.5 text-xs font-bold text-base">
                Recommended
              </span>
            )}
            <p className="text-lg font-semibold text-text-primary">Accelerate</p>
            <p className="mt-2 font-display text-2xl font-bold text-text-primary">
              Rs {acceleratePrice.toLocaleString('en-IN')}
            </p>
            <p className="mb-2 mt-1.5 text-sm text-text-muted">per month</p>
            <CompareFeatureList features={ACCELERATE_FEATURES} />
            {isAccelerate ? (
              <button type="button" disabled className={neutralButtonClass}>
                Your Plan
              </button>
            ) : (
              <button
                type="button"
                disabled={paying !== null}
                onClick={() => void handleUpgrade('accelerate')}
                className="w-fit rounded-lg bg-accent-gold px-6 py-2.5 text-sm font-bold text-base transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {paying === 'accelerate' ? 'Opening checkout…' : 'Upgrade to Accelerate'}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Money-back guarantee */}
      <div className="rounded-card border border-accent-green bg-cyan-deep px-6 py-5 text-center">
        <div className="flex items-center justify-center gap-2">
          <GuaranteeCheckIcon />
          <p className="text-sm font-bold text-accent-green">30-Day Money-Back Guarantee</p>
        </div>
        <p className="mt-2 text-sm text-text-muted">
          Not satisfied? Get a full refund within 30 days, no questions asked.
        </p>
      </div>
    </div>
  );
}
