'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, useUser } from '@/lib/clerk-react';
import {
  createOrder,
  openOrderCheckout,
  verifyPayment,
  fetchMyPlanStatus,
  type PlanStatus,
} from '@/lib/razorpay-checkout';
import { AccountTopBar } from '@/components/ui/AccountTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import { usePlan } from '@/contexts/PlanContext';
import { usePlanCatalog } from '@/hooks/usePlanCatalog';

type PlanFeature = { label: string; included: boolean };
type PlanTier = 'discover' | 'rise' | 'accelerate';

const FEATURES_BY_TIER: Record<PlanTier, readonly PlanFeature[]> = {
  discover: [
    { label: 'Preview Trajectory', included: true },
    { label: '1 trajectory generation per month', included: true },
    { label: 'Limited Skill Mapping', included: true },
    { label: 'No Milestone Tracking', included: false },
    { label: 'No Lifter Browsing', included: false },
    { label: 'No Pulse Insights', included: false },
  ],
  rise: [
    { label: 'Full AI Trajectory', included: true },
    { label: 'Milestone Tracking + ROI', included: true },
    { label: 'Weekly AI Actions', included: true },
    { label: 'Pulse Insights (3/wk)', included: true },
    { label: 'Lifter Browsing', included: true },
    { label: 'No Session Booking', included: false },
  ],
  accelerate: [
    { label: 'Everything in Rise', included: true },
    { label: 'Unlimited Mentor Sessions', included: true },
    { label: 'Community Access', included: true },
    { label: 'Unlimited Pulse Insights', included: true },
    { label: 'Priority AI regeneration', included: true },
    { label: 'Advanced Career Analytics', included: true },
  ],
} as const;

// Descriptions for each `included: false` label that can appear in
// FEATURES_BY_TIER — "What you are missing" derives its cards from that same
// per-tier feature list (via missingFeatures below) instead of a separately
// hand-maintained list, so the two can no longer drift out of sync.
const MISSING_FEATURE_DESCRIPTIONS: Record<string, string> = {
  'No Milestone Tracking': 'Track every milestone and see your ROI as you progress.',
  'No Lifter Browsing': 'Browse and connect with expert Lifters on your path.',
  'No Pulse Insights': 'Get regular AI-powered pulse insights on your progress.',
  'No Session Booking': 'Book live sessions with expert Lifters.',
};

function missingFeatureTitle(label: string): string {
  return label.replace(/^No\s+/, '');
}

const TRUST_ITEMS = [
  {
    icon: '/images/timer-outline-icon.png',
    title: '30 day money back guarantee',
    description: 'Not satisfied? Get a full refund within 30 days.',
  },
  {
    icon: '/images/trust-cancel-icon.png',
    title: 'Cancel Anytime',
    description: 'You can cancel or change your plan at any time.',
  },
  {
    icon: '/images/trust-lock-icon.png',
    title: 'Secure Payments',
    description: 'Your payment information is encrypted and safe.',
  },
  {
    icon: '/images/trust-verified-icon.png',
    title: 'No Hidden Changes',
    description: 'Transparent pricing. No surprises.',
  },
] as const;

const DISABLED_PLAN_BUTTON_CLASS =
  'mt-auto flex h-[44px] w-full items-center justify-center rounded-[10px] bg-dash-disabled-btn-bg font-outfit text-[15px] text-dash-disabled-btn-text disabled:cursor-not-allowed';

const PLAN_PRICES: Record<'rise' | 'accelerate', number> = {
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

function tierLabel(tier: string): string {
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

function MissingCard({
  title,
  description,
  onUpgradeClick,
}: {
  title: string;
  description: string;
  onUpgradeClick: () => void;
}) {
  return (
    <article className="dash-session-card group relative flex flex-col overflow-hidden rounded-[22px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-4 shadow-[0px_0px_11px_0px_rgba(0,0,0,0.08)] transition-[border-color,box-shadow] hover:border-transparent hover:shadow-[0px_0px_11px_0px_rgba(90,90,90,0.3)]">
      <div className="relative mb-6 flex h-[51px] w-[51px] items-center justify-center rounded-full bg-dash-tag-purple-bg transition-colors group-hover:bg-dash-tag-teal-bg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/profile-metric-padlock-icon.png"
          alt=""
          className="relative z-[1] h-6 w-6 object-contain opacity-100 transition-opacity group-hover:opacity-0"
          aria-hidden
        />
        <div
          className="brand-gradient-bg pointer-events-none absolute left-1/2 top-1/2 z-[2] h-6 w-6 -translate-x-1/2 -translate-y-1/2 opacity-0 transition-opacity group-hover:opacity-100 [mask-image:url(/images/profile-metric-padlock-icon.png)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]"
          aria-hidden
        />
      </div>
      <h3 className="font-outfit text-[16px] font-medium text-auth-text transition-colors group-hover:text-white">
        {title}
      </h3>
      <p className="mt-2 flex-1 font-outfit text-sm text-dash-text-body-muted transition-colors group-hover:text-white">
        {description}
      </p>
      <button
        type="button"
        onClick={onUpgradeClick}
        className="mt-4 flex h-[32px] items-center justify-center gap-1.5 self-start rounded-[7px] bg-auth-btn px-4 font-outfit text-xs text-white transition-colors group-hover:bg-white group-hover:text-dash-tab-active-text"
      >
        Upgrade
      </button>
    </article>
  );
}

function PlanCard({
  title,
  titleClassName,
  price,
  priceClassName = 'text-white',
  badge,
  features,
  isCurrent = false,
  cta,
}: {
  title: string;
  titleClassName: string;
  price: ReactNode;
  priceClassName?: string;
  badge?: string;
  features: readonly PlanFeature[];
  isCurrent?: boolean;
  cta: ReactNode;
}) {
  return (
    <article
      className={`relative flex h-full flex-col rounded-[28px] p-6 shadow-[0px_0px_16px_0px_rgba(0,0,0,0.08)] ${
        isCurrent ? 'dash-current-plan-card' : 'border border-dash-card-border bg-dash-card-bg'
      }`}
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className={`font-outfit text-[16px] font-semibold ${titleClassName}`}>{title}</p>
        {badge && (
          <span className="rounded-md bg-dash-insight-tag-bg px-3 py-1 font-outfit text-xs">
            <span className="brand-gradient-text">{badge}</span>
          </span>
        )}
      </div>

      <p className={`mb-6 font-outfit text-[26px] font-medium ${priceClassName}`}>{price}</p>

      <ul className="mb-8 flex flex-1 flex-col gap-3">
        {features.map(({ label, included }) => (
          <li key={label} className="flex items-center gap-2">
            {included ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/images/compare-feature-check-icon.png"
                alt=""
                className="h-3 w-3 shrink-0 object-contain"
                aria-hidden
              />
            ) : (
              <svg viewBox="0 0 12 12" fill="none" aria-hidden className="h-3 w-3 shrink-0 text-dash-feature-excluded-text">
                <path
                  d="M2 2l8 8M10 2l-8 8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            )}
            <span
              className={`font-outfit text-sm ${included ? 'text-auth-placeholder' : 'text-dash-feature-excluded-text'}`}
            >
              {label}
            </span>
          </li>
        ))}
      </ul>

      {cta}
    </article>
  );
}

function TrustItem({ icon, title, description }: { icon: string; title: string; description: string }) {
  return (
    <div className="flex items-start gap-4">
      <div className="relative h-11 w-11 shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/trust-icon-bg.png" alt="" className="absolute inset-0 h-11 w-11 object-cover" aria-hidden />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={icon}
          alt=""
          className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 object-contain"
          aria-hidden
        />
      </div>
      <div>
        <p className="font-outfit text-[20px] font-medium text-auth-text">{title}</p>
        <p className="mt-1 font-outfit text-[16px] font-light text-dash-text-description">{description}</p>
      </div>
    </div>
  );
}

export default function SettingsSubscriptionPage() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const { refresh: refreshPlan } = usePlan();
  const [planStatus, setPlanStatus] = useState<PlanStatus | null>(null);
  // Which tiers actually exist (is_active in the plans table) and at what
  // price — never a hardcoded 3-tier assumption. See hooks/usePlanCatalog.ts.
  const { entries: planEntries, error: catalogError, retry: retryCatalog } = usePlanCatalog();
  const riseEntry = planEntries.find((e) => e.tier === 'rise');
  const accelerateEntry = planEntries.find((e) => e.tier === 'accelerate');
  const livePrices: Record<'rise' | 'accelerate', number> = {
    rise: riseEntry?.monthly?.price_inr ?? riseEntry?.yearly?.price_inr ?? PLAN_PRICES.rise,
    accelerate: accelerateEntry?.monthly?.price_inr ?? accelerateEntry?.yearly?.price_inr ?? PLAN_PRICES.accelerate,
  };
  const [paying, setPaying] = useState<PlanTier | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [paySuccess, setPaySuccess] = useState<'active' | 'stacked' | null>(null);
  const comparePlansRef = useRef<HTMLElement>(null);

  const userType = user?.publicMetadata?.userType as 'riser' | 'lifter' | 'both' | undefined;
  const isLifterOnly = userType === 'lifter';

  useEffect(() => {
    if (isLoaded && isSignedIn && isLifterOnly) {
      router.replace('/settings-profile');
    }
  }, [isLoaded, isSignedIn, isLifterOnly, router]);

  useEffect(() => {
    if (!isSignedIn) return;
    getToken()
      .then((token) => (token ? fetchMyPlanStatus(token) : null))
      .then((status) => {
        if (status) setPlanStatus(status);
      })
      .catch(() => {});
  }, [isSignedIn, getToken]);

  async function handleUpgrade(tier: 'rise' | 'accelerate') {
    if (!isSignedIn || !user) return;
    setPaying(tier);
    setPayError(null);
    setPaySuccess(null);
    try {
      const token = await getToken();
      if (!token) {
        setPayError('Session expired — please sign in again.');
        setPaying(null);
        return;
      }
      const { orderId, planDisplayName, priceInr } = await createOrder(`${tier}-monthly`, token);
      await openOrderCheckout({
        orderId,
        amountPaise: priceInr * 100,
        planDisplayName,
        userName: user.fullName ?? '',
        userEmail: user.primaryEmailAddress?.emailAddress ?? '',
        onSuccess: async (response) => {
          try {
            const verified = await verifyPayment(
              response.razorpay_order_id!,
              response.razorpay_payment_id,
              response.razorpay_signature,
            );
            // Fetch a fresh token here rather than reusing the one captured
            // before openOrderCheckout — the Razorpay modal can keep the user
            // busy well past a Clerk session token's ~60s lifetime, and a
            // stale token here 401s, gets silently swallowed below, and
            // leaves this page showing the old plan despite the payment (and
            // the success message) having gone through correctly.
            const freshToken = await getToken();
            const fresh = freshToken ? await fetchMyPlanStatus(freshToken).catch(() => null) : null;
            if (fresh) setPlanStatus(fresh);
            // Broadcast the new plan to every other mounted component reading
            // it via usePlan() (e.g. the gated Feeds nav item) — not just this
            // page's own local planStatus state.
            void refreshPlan();
            setPaySuccess(verified.isStacked ? 'stacked' : 'active');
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

  const currentTier = (planStatus?.active ? baseTier(planStatus.active.planSlug) : (planStatus?.plan ?? 'discover')) as PlanTier;
  const currentPlanLabel = tierLabel(currentTier);
  const nextBilling = planStatus?.active?.periodEnd ?? null;
  const queued = planStatus?.queued ?? null;
  const queuedTier = queued ? baseTier(queued.planSlug) : null;
  const isDiscover = currentTier === 'discover';
  const isRise = currentTier === 'rise';
  const isAccelerate = currentTier === 'accelerate';
  const currentPrice = isAccelerate ? livePrices.accelerate : isRise ? livePrices.rise : 0;
  const currentFeatures = FEATURES_BY_TIER[currentTier] ?? FEATURES_BY_TIER.discover;
  const missingFeatures = currentFeatures
    .filter((f) => !f.included)
    .map((f) => ({
      title: missingFeatureTitle(f.label),
      description: MISSING_FEATURE_DESCRIPTIONS[f.label] ?? f.label,
    }));

  if (!isLoaded || (isSignedIn && isLifterOnly)) {
    return (
      <div className="min-h-screen w-full bg-dash-header-bg">
        <AccountTopBar />
        <div className="flex h-[60vh] items-center justify-center">
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <AccountTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Account</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career.
            </p>
          </div>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span>Settings</span>
          </p>
        </header>

        {!isLoaded || !isSignedIn ? (
          <p className="font-outfit text-sm text-dash-text-quiet">
            {!isLoaded ? 'Loading…' : 'Sign in to manage your subscription.'}
          </p>
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

            <div className="flex min-w-0 flex-1 flex-col gap-10">
              {/* Current plan */}
              <section className="relative overflow-hidden rounded-[24px] p-5 sm:p-8 lg:rounded-[40px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/subscriptions.png"
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                  aria-hidden
                />
                <div className="relative flex flex-col gap-3">
                  <p className="brand-gradient-text font-outfit text-[16px] font-semibold">Current Plan</p>
                  <p className="font-outfit text-[26px] font-medium text-white sm:text-[30px]">
                    <span className="text-brand-green">{currentPlanLabel}</span>{' '}
                    {currentPrice > 0 && (
                      <span>
                        (Rs. {currentPrice.toLocaleString('en-IN')}{' '}
                        <span className="relative top-[2px] text-sm text-dash-price-suffix">/ month</span>)
                      </span>
                    )}
                  </p>
                  <p className="font-outfit text-sm text-dash-price-suffix sm:text-[16px]">
                    {nextBilling
                      ? `renews on ${fmtDate(nextBilling)}`
                      : isDiscover
                        ? 'Free plan — no billing'
                        : ''}
                    {queuedTier && (
                      <span className="ml-2 text-brand-green">
                        · switching to {tierLabel(queuedTier)} on {fmtDate(queued?.periodStart)}
                      </span>
                    )}
                  </p>

                  <p className="mt-3 font-outfit text-[16px] font-medium text-auth-text">Features Included</p>
                  <div className="flex flex-wrap gap-2">
                    {currentFeatures
                      .filter((f) => f.included)
                      .map((feature) => (
                        <span
                          key={feature.label}
                          className="inline-flex items-center rounded-md bg-dash-insight-tag-bg px-3 py-1 font-outfit text-xs"
                        >
                          <span className="brand-gradient-text">{feature.label}</span>
                        </span>
                      ))}
                  </div>
                </div>
              </section>

              {/* What you are missing */}
              {missingFeatures.length > 0 && (
                <section aria-label="What you are missing">
                  <h2 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">What you are missing</h2>
                  <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                    Upgrade to Accelerate and unlock your full potential
                  </p>
                  <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                    {missingFeatures.map((feature) => (
                      <MissingCard
                        key={feature.title}
                        {...feature}
                        onUpgradeClick={() =>
                          comparePlansRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Compare plans */}
              <section aria-label="Compare plans" ref={comparePlansRef}>
                <h2 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Compare Plans</h2>
                <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                  Choose the plan that fits your goals
                </p>

                {payError && <p className="mt-4 font-outfit text-sm text-accent-red">{payError}</p>}
                {paySuccess === 'active' && (
                  <p className="mt-4 font-outfit text-sm text-accent-green">Plan upgraded successfully!</p>
                )}
                {paySuccess === 'stacked' && (
                  <p className="mt-4 font-outfit text-sm text-accent-green">
                    Payment received — this plan will start automatically when your current billing period ends.
                  </p>
                )}

                {catalogError && !riseEntry && !accelerateEntry && !isRise && !isAccelerate && (
                  <div className="mt-6 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
                    <p className="font-outfit text-sm text-dash-badge-red">
                      Couldn&apos;t load Rise/Accelerate plan options right now.
                    </p>
                    <button
                      type="button"
                      onClick={retryCatalog}
                      className="mt-2 rounded-lg border border-dash-badge-red/40 px-3 py-1.5 font-outfit text-sm text-dash-badge-red transition-colors hover:bg-dash-badge-red/10"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div
                  className={`mt-6 grid grid-cols-1 gap-6 ${
                    // A tier's card still shows if the signed-in user is currently
                    // on it (grandfathered), even if it's since been deactivated —
                    // otherwise hide it entirely. Never show a tier that's neither
                    // active nor anyone's current plan (the DRIFT-066 phantom-
                    // Accelerate-in-PROD case this section exists to fix).
                    (riseEntry || isRise) && (accelerateEntry || isAccelerate) ? 'md:grid-cols-3' : 'md:grid-cols-2'
                  }`}
                >
                  <PlanCard
                    title="Discover"
                    titleClassName="brand-gradient-text"
                    price="Free Plan"
                    badge={isDiscover ? 'Current Plan' : undefined}
                    features={FEATURES_BY_TIER.discover}
                    isCurrent={isDiscover}
                    cta={
                      <button type="button" disabled className={DISABLED_PLAN_BUTTON_CLASS}>
                        {isDiscover ? 'Your Plan' : 'Not Available as a Downgrade'}
                      </button>
                    }
                  />

                  {(riseEntry || isRise) && (
                    <PlanCard
                      title="Rise"
                      titleClassName="brand-gradient-text"
                      badge={isRise ? 'Current Plan' : undefined}
                      price={
                        <>
                          <span className="text-brand-green">Rs. {livePrices.rise.toLocaleString('en-IN')}</span>{' '}
                          <span className="relative top-[2px] text-sm font-medium text-dash-price-suffix">/ month</span>
                        </>
                      }
                      features={FEATURES_BY_TIER.rise}
                      isCurrent={isRise}
                      cta={
                        isRise ? (
                          <button type="button" disabled className={DISABLED_PLAN_BUTTON_CLASS}>
                            Your Current Plan
                          </button>
                        ) : isDiscover ? (
                          <button
                            type="button"
                            disabled={paying !== null}
                            onClick={() => void handleUpgrade('rise')}
                            className="group mt-auto flex h-[44px] w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[15px] text-white transition-colors hover:bg-white hover:text-dash-tab-active-text disabled:opacity-60"
                          >
                            {paying === 'rise' ? 'Opening checkout…' : 'Upgrade to Rise'}
                          </button>
                        ) : (
                          <button type="button" disabled className={DISABLED_PLAN_BUTTON_CLASS}>
                            Included in Accelerate
                          </button>
                        )
                      }
                    />
                  )}

                  {(accelerateEntry || isAccelerate) && (
                    <PlanCard
                      title="Accelerate"
                      titleClassName="dash-insight-gradient-text"
                      badge={isAccelerate ? 'Current Plan' : undefined}
                      price={
                        <>
                          <span className="text-dash-tag-purple-text">Rs. {livePrices.accelerate.toLocaleString('en-IN')}</span>{' '}
                          <span className="relative top-[2px] text-sm font-medium text-dash-price-suffix">/ month</span>
                        </>
                      }
                      features={FEATURES_BY_TIER.accelerate}
                      isCurrent={isAccelerate}
                      cta={
                        isAccelerate ? (
                          <button type="button" disabled className={DISABLED_PLAN_BUTTON_CLASS}>
                            Your Plan
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={paying !== null}
                            onClick={() => void handleUpgrade('accelerate')}
                            className="group mt-auto flex h-[44px] w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[15px] text-white transition-colors hover:bg-white hover:text-dash-tab-active-text disabled:opacity-60"
                          >
                            {paying === 'accelerate' ? 'Opening checkout…' : 'Upgrade to Accelerate'}
                          </button>
                        )
                      }
                    />
                  )}
                </div>
              </section>

              {/* Trust panel */}
              <section
                aria-label="Safe secure hassle free"
                className="relative overflow-hidden rounded-[24px] bg-dash-card-bg p-6 sm:p-10 lg:rounded-[40px]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/payment-trust-grid-bg.png"
                  alt=""
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
                  aria-hidden
                />
                <h2 className="relative mb-8 text-center font-outfit text-lg font-semibold text-auth-text lg:text-2xl">
                  Safe. Secure. Hassle Free.
                </h2>
                <div className="relative grid grid-cols-1 gap-8 sm:grid-cols-2">
                  {TRUST_ITEMS.map((item) => (
                    <TrustItem key={item.title} {...item} />
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
