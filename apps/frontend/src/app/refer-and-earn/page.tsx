'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';

const STATS = [
  { label: 'Invited Friend', value: '12', icon: '/images/refer-invite-friend-icon.png' },
  { label: 'SignUps', value: '04', icon: '/images/refer-signup-icon.png' },
  { label: 'Subscribed', value: '04', icon: '/images/refer-subscribed-icon.png' },
  { label: 'Earned', value: '₹2000', icon: '/images/refer-earned-icon.png' },
] as const;

const MILESTONES = [
  { amount: '₹500', unlocked: true },
  { amount: '₹1000', unlocked: true },
  { amount: '₹1500', unlocked: true },
  { amount: '₹2000', unlocked: true },
  { amount: '₹2500', unlocked: false },
] as const;

const REFERRED_USERS = [
  {
    name: 'Arun Kumar',
    email: 'arunkumar@gmail.com',
    status: 'Subscribed' as const,
    amount: '₹500',
  },
  {
    name: 'Arun Kumar',
    email: 'arunkumar@gmail.com',
    status: 'Signed Up' as const,
    amount: '₹500',
  },
  {
    name: 'Arun Kumar',
    email: 'arunkumar@gmail.com',
    status: 'Invited' as const,
    amount: '-',
  },
] as const;

function StatCard({ label, value, icon }: (typeof STATS)[number]) {
  return (
    <article className="dash-mission-gradient-bg flex h-[135px] flex-col justify-between rounded-[24px] border-[0.5px] border-dash-calendar-muted px-4 py-4 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]">
      <div className="flex items-center gap-2.5">
        <div className="flex h-[51px] w-[51px] shrink-0 items-center justify-center rounded-full bg-dash-refer-icon-bg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={icon} alt="" className="h-6 w-6 object-contain" aria-hidden />
        </div>
        <p className="font-outfit text-[16px] font-medium text-auth-text">{label}</p>
      </div>
      <p className="font-outfit text-[32px] font-medium text-auth-text">{value}</p>
    </article>
  );
}

function StatusBadge({ status }: { status: (typeof REFERRED_USERS)[number]['status'] }) {
  return (
    <span className="inline-flex h-[25px] shrink-0 items-center justify-center rounded-md bg-dash-insight-tag-bg px-3">
      <span className="brand-gradient-text font-outfit text-xs">{status}</span>
    </span>
  );
}

export default function ReferAndEarnPage() {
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

          <div className="flex min-w-0 flex-1 flex-col gap-8">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {STATS.map((stat) => (
                <StatCard key={stat.label} {...stat} />
              ))}
            </div>

            <section aria-label="Reward progress" className="rounded-[24px] bg-dash-insight-tag-bg p-5 sm:p-8">
              <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                <h3 className="font-outfit text-lg font-medium text-dash-label-text">Reward Progress</h3>
                <span className="inline-flex h-[37px] items-center justify-center rounded-[10px] border border-dash-refer-badge-border bg-dash-refer-icon-bg px-5">
                  <span className="brand-gradient-text font-outfit text-[16px]">4/5 Subscribed</span>
                </span>
              </div>

              <div className="overflow-x-auto pb-2 [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-16px),transparent)]">
                <div className="flex min-w-max items-center">
                  {MILESTONES.map((milestone, index) => (
                    <Fragment key={milestone.amount}>
                      <div className="flex w-16 flex-col items-center gap-3">
                        {milestone.unlocked ? (
                          <div
                            className="brand-gradient-bg flex h-[51px] w-[51px] shrink-0 items-center justify-center rounded-full"
                            style={{ boxShadow: '0 0 18px rgba(22,243,162,0.35)' }}
                            aria-hidden
                          >
                            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none">
                              <path
                                d="M4.5 10.5 8.2 14.2 15.5 5.8"
                                stroke="white"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </div>
                        ) : (
                          <div
                            className="flex h-[51px] w-[51px] shrink-0 items-center justify-center rounded-full border border-dash-refer-locked-border bg-dash-refer-icon-bg"
                            aria-hidden
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src="/images/profile-metric-padlock-icon.png"
                              alt=""
                              className="h-5 w-5 object-contain brightness-0 invert"
                            />
                          </div>
                        )}
                        <span className="font-outfit text-[16px] font-medium text-white">{milestone.amount}</span>
                      </div>
                      {index < MILESTONES.length - 1 && (
                        <div className="brand-gradient-bg mb-6 h-0.5 w-16 shrink-0 sm:w-24" aria-hidden />
                      )}
                    </Fragment>
                  ))}
                </div>
              </div>

              <p className="mt-8 flex flex-col gap-1.5 rounded-[10px] bg-dash-refer-status-bg p-5">
                <span className="font-outfit text-[16px] font-semibold text-dash-payment-tab-text">
                  You have earned ₹2,000
                </span>
                <span className="font-outfit text-sm font-light text-dash-payment-subtitle">
                  1 more successfull Subscription to unlock ₹2,500 bonus
                </span>
              </p>
            </section>

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Refer &amp; Earn</h2>
                <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                  Invite friends &amp; earn reward together.
                </p>
              </div>
              <Link
                href="/invite-friends"
                className="flex h-[37px] shrink-0 items-center justify-center gap-2 rounded-[10px] bg-auth-btn px-5 font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
              >
                + Invite Friends
              </Link>
            </div>

            <section
              aria-label="Referred users"
              className="rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-5 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
            >
              <h3 className="mb-6 font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Referred Users</h3>

              <div className="flex flex-col divide-y divide-white/5">
                {REFERRED_USERS.map((user, index) => (
                  <div
                    key={`${user.status}-${index}`}
                    className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/arun-kumar-avatar.png"
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-full object-cover"
                      />
                      <div className="min-w-0">
                        <p className="font-outfit text-[16px] font-medium text-white">{user.name}</p>
                        <p className="font-outfit text-[13px] text-dash-text-quiet">{user.email}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <StatusBadge status={user.status} />
                      <div className="h-5 w-px bg-dash-card-divider" aria-hidden />
                      <span className="font-outfit text-[16px] font-medium text-white">{user.amount}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
