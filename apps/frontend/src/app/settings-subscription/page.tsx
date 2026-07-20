'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';

const CURRENT_PLAN_FEATURES = [
  'AI Trajectory',
  'Milestone Tracking',
  'Career-Value ROI',
  'Weekly Actions AI',
  'Pulse Insights (3/wk)',
  'Lifter Browsing',
] as const;

const MISSING_FEATURES = [
  {
    title: 'Unlimited Lifter Sessions',
    description: 'Book as many expert sessions as you need.',
  },
  {
    title: 'Community Access',
    description: 'Join 2800+ professionals on similar career paths.',
  },
  {
    title: 'Unlimited AI Insights',
    description: 'Get personalised market signals & insights everyday.',
  },
  {
    title: 'Priority AI Regeneration',
    description: 'Refresh your roadmap instantly with priority processing.',
  },
] as const;

const DISCOVER_FEATURES = [
  { label: 'Preview Trajectory', included: true },
  { label: '1 trajectory generation per month', included: true },
  { label: 'Limited Skill Mapping', included: true },
  { label: 'No Milestone Tracking', included: false },
  { label: 'No Lifter Browsing', included: false },
  { label: 'No Pulse Insights', included: false },
] as const;

const RISE_FEATURES = [
  { label: 'Full AI Trajectory', included: true },
  { label: 'Milestone Tracking + ROI', included: true },
  { label: 'Weekly AI Actions', included: true },
  { label: 'Pulse Insights (3/wk)', included: true },
  { label: 'Lifter Browsing', included: true },
  { label: 'No Session Booking', included: false },
] as const;

const ACCELERATE_FEATURES = [
  { label: 'Everything in Rise', included: true },
  { label: 'Unlimited Mentor Sessions', included: true },
  { label: 'Community Access', included: true },
  { label: 'Unlimited Pulse Insights', included: true },
  { label: 'Priority AI regeneration', included: true },
  { label: 'Advanced Career Analytics', included: true },
] as const;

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

function MissingCard({ title, description }: { title: string; description: string }) {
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
      <Link
        href="/pricing"
        className="mt-4 flex h-[32px] items-center justify-center gap-1.5 self-start rounded-[7px] bg-auth-btn px-4 font-outfit text-xs text-white transition-colors group-hover:bg-white group-hover:text-dash-tab-active-text"
      >
        Upgrade
      </Link>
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
  features: ReadonlyArray<{ label: string; included: boolean }>;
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
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={included ? '/images/compare-feature-check-icon.png' : '/images/compare-feature-excluded-icon.png'}
              alt=""
              className="h-3 w-3 shrink-0 object-contain"
              aria-hidden
            />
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
  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <DashboardTopBar />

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
                  <span className="text-brand-green">Rise</span>{' '}
                  <span>
                    (Rs. 999 <span className="relative top-[2px] text-sm text-dash-price-suffix">/ month</span>)
                  </span>
                </p>
                <p className="font-outfit text-sm text-dash-price-suffix sm:text-[16px]">renews on Dec 24, 2027</p>

                <p className="mt-3 font-outfit text-[16px] font-medium text-auth-text">Features Included</p>
                <div className="flex flex-wrap gap-2">
                  {CURRENT_PLAN_FEATURES.map((feature) => (
                    <span
                      key={feature}
                      className="inline-flex items-center rounded-md bg-dash-insight-tag-bg px-3 py-1 font-outfit text-xs"
                    >
                      <span className="brand-gradient-text">{feature}</span>
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* What you are missing */}
            <section aria-label="What you are missing">
              <h2 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">What you are missing</h2>
              <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                Upgrade to Accelerate and unlock your full potential
              </p>
              <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {MISSING_FEATURES.map((feature) => (
                  <MissingCard key={feature.title} {...feature} />
                ))}
              </div>
            </section>

            {/* Compare plans */}
            <section aria-label="Compare plans">
              <h2 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Compare Plans</h2>
              <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                Choose the plan that fits your goals
              </p>
              <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
                <PlanCard
                  title="Discover"
                  titleClassName="brand-gradient-text"
                  price="Free Plan"
                  features={DISCOVER_FEATURES}
                  cta={
                    <button type="button" disabled className={DISABLED_PLAN_BUTTON_CLASS}>
                      Current Users Only
                    </button>
                  }
                />

                <PlanCard
                  title="Rise"
                  titleClassName="brand-gradient-text"
                  badge="Current Plan"
                  price={
                    <>
                      <span className="text-brand-green">Rs. 999</span>{' '}
                      <span className="relative top-[2px] text-sm font-medium text-dash-price-suffix">/ month</span>
                    </>
                  }
                  features={RISE_FEATURES}
                  isCurrent
                  cta={
                    <button type="button" disabled className={DISABLED_PLAN_BUTTON_CLASS}>
                      Your Current Plan
                    </button>
                  }
                />

                <PlanCard
                  title="Accelerate"
                  titleClassName="dash-insight-gradient-text"
                  price={
                    <>
                      <span className="text-dash-tag-purple-text">Rs. 1,999</span>{' '}
                      <span className="relative top-[2px] text-sm font-medium text-dash-price-suffix">/ month</span>
                    </>
                  }
                  features={ACCELERATE_FEATURES}
                  cta={
                    <Link
                      href="/pricing"
                      className="group mt-auto flex h-[44px] w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[15px] text-white transition-colors hover:bg-white hover:text-dash-tab-active-text"
                    >
                      Upgrade to Accelerate
                    </Link>
                  }
                />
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
      </main>
    </div>
  );
}
