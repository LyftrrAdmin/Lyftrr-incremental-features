'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { useAuth, useUser } from '@/lib/clerk-react';
import { AccountTopBar } from '@/components/ui/AccountTopBar';
import { RoleAwareLink } from '@/components/ui/RoleAwareLink';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import { fetchMyReferralStats, formatInr, formatRewardLabel, type ReferralStats } from '@/lib/referrals';
import { LIFTER_REFERRAL_CONVERSION_BONUS_INR } from '@lyftrr/constants';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function StatCard({ label, value, icon }: { label: string; value: string; icon: string }) {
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

/**
 * Purely client-computed cash-progress figures for a Lifter's flat-bonus referral system —
 * no dedicated tier data needed, just the running `earnedInr` total. Progress is tracked in
 * ₹500 brackets (the conversion-bonus size): the bracket already banked, and how much of the
 * current one is filled.
 */
function lifterCashProgress(earnedInr: number) {
  const CASH_MILESTONE_INR = LIFTER_REFERRAL_CONVERSION_BONUS_INR;
  const bracketStart = Math.floor(earnedInr / CASH_MILESTONE_INR) * CASH_MILESTONE_INR;
  const nextMilestone = earnedInr % CASH_MILESTONE_INR === 0 ? earnedInr + CASH_MILESTONE_INR : bracketStart + CASH_MILESTONE_INR;
  const remaining = nextMilestone - earnedInr;
  const progressPct = Math.round(((earnedInr - (nextMilestone - CASH_MILESTONE_INR)) / CASH_MILESTONE_INR) * 100);
  return { nextMilestone, remaining, progressPct };
}

function StatusBadge({ status }: { status: 'Signed Up' | 'Subscribed' }) {
  return (
    <span className="inline-flex h-[25px] shrink-0 items-center justify-center rounded-md bg-dash-insight-tag-bg px-3">
      <span className="brand-gradient-text font-outfit text-xs">{status}</span>
    </span>
  );
}

export default function ReferAndEarnPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const isLifterOnly = user?.publicMetadata?.userType === 'lifter';
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        const res = await fetchMyReferralStats(ac.signal);
        if (!ac.signal.aborted) setStats(res);
      } catch {
        if (!ac.signal.aborted) setError(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const rewardsEarned = stats?.rewards.filter((r) => r.status === 'applied').length ?? 0;
  const nextTier = stats?.tiers.find((t) => t.conversionsRequired > (stats.stats.converted ?? 0)) ?? null;
  const cashProgress = stats ? lifterCashProgress(stats.stats.earnedInr) : null;

  const cards = stats
    ? [
        { label: 'Link Clicks', value: String(stats.stats.clicked), icon: '/images/refer-invite-friend-icon.png' },
        { label: 'SignUps', value: String(stats.stats.signedUp), icon: '/images/refer-signup-icon.png' },
        { label: 'Converted', value: String(stats.stats.converted), icon: '/images/refer-subscribed-icon.png' },
        {
          label: 'Rewards Earned',
          value: isLifterOnly ? formatInr(stats.stats.earnedInr) : String(rewardsEarned),
          icon: '/images/refer-earned-icon.png',
        },
      ]
    : [];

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
            <Link href={RISER_HOME_URL} className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span>Settings</span>
          </p>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

          {!isLoaded || loading ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
          ) : !isSignedIn ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Sign in to view your referrals.</p>
          ) : error || !stats ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Could not load your referral stats.</p>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col gap-8">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {cards.map((stat) => (
                  <StatCard key={stat.label} {...stat} />
                ))}
              </div>

              {isLifterOnly ? (
                <section aria-label="Reward progress" className="rounded-[24px] bg-dash-insight-tag-bg p-5 sm:p-8">
                  <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                    <h3 className="font-outfit text-lg font-medium text-dash-label-text">Reward Progress</h3>
                    <span className="inline-flex h-[37px] items-center justify-center rounded-[10px] border border-dash-refer-badge-border bg-dash-refer-icon-bg px-5">
                      <span className="brand-gradient-text font-outfit text-[16px]">
                        {formatInr(stats.stats.earnedInr)} earned
                      </span>
                    </span>
                  </div>

                  <div className="h-[7px] w-full overflow-hidden rounded-[100px] bg-dash-track-bg">
                    <div
                      className="brand-gradient-bg h-full rounded-[100px]"
                      style={{ width: `${cashProgress?.progressPct ?? 0}%` }}
                    />
                  </div>

                  <p className="mt-8 flex flex-col gap-1.5 rounded-[10px] bg-dash-refer-status-bg p-5">
                    <span className="font-outfit text-[16px] font-semibold text-dash-payment-tab-text">
                      {formatInr(stats.stats.earnedInr)} earned
                    </span>
                    {cashProgress && (
                      <span className="font-outfit text-sm font-light text-dash-payment-subtitle">
                        {cashProgress.remaining === 500
                          ? `1 more successful referral conversion to unlock ${formatInr(cashProgress.nextMilestone)}`
                          : `${formatInr(cashProgress.remaining)} more to unlock ${formatInr(cashProgress.nextMilestone)}`}
                      </span>
                    )}
                  </p>
                </section>
              ) : (
                stats.tiers.length > 0 && (
                <section aria-label="Reward progress" className="rounded-[24px] bg-dash-insight-tag-bg p-5 sm:p-8">
                  <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                    <h3 className="font-outfit text-lg font-medium text-dash-label-text">Reward Progress</h3>
                    <span className="inline-flex h-[37px] items-center justify-center rounded-[10px] border border-dash-refer-badge-border bg-dash-refer-icon-bg px-5">
                      <span className="brand-gradient-text font-outfit text-[16px]">
                        {stats.stats.converted}/{stats.tiers[stats.tiers.length - 1]?.conversionsRequired} converted
                      </span>
                    </span>
                  </div>

                  <div className="overflow-x-auto pb-2 [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-16px),transparent)]">
                    <div className="flex min-w-max items-center">
                      {stats.tiers.map((tier, index) => {
                        const unlocked = stats.stats.converted >= tier.conversionsRequired;
                        return (
                          <Fragment key={tier.conversionsRequired}>
                            <div className="flex w-24 flex-col items-center gap-3">
                              {unlocked ? (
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
                              <span className="text-center font-outfit text-xs font-medium text-white">
                                {tier.conversionsRequired} referrals
                              </span>
                              <span className="text-center font-outfit text-[11px] text-dash-text-quiet">
                                {formatRewardLabel(tier.rewardType, tier.rewardValue)}
                              </span>
                            </div>
                            {index < stats.tiers.length - 1 && (
                              <div className="brand-gradient-bg mb-9 h-0.5 w-16 shrink-0 sm:w-24" aria-hidden />
                            )}
                          </Fragment>
                        );
                      })}
                    </div>
                  </div>

                  <p className="mt-8 flex flex-col gap-1.5 rounded-[10px] bg-dash-refer-status-bg p-5">
                    <span className="font-outfit text-[16px] font-semibold text-dash-payment-tab-text">
                      You&apos;ve converted {stats.stats.converted} {stats.stats.converted === 1 ? 'referral' : 'referrals'}
                    </span>
                    {nextTier && (
                      <span className="font-outfit text-sm font-light text-dash-payment-subtitle">
                        {nextTier.conversionsRequired - stats.stats.converted} more to unlock{' '}
                        {formatRewardLabel(nextTier.rewardType, nextTier.rewardValue)}
                      </span>
                    )}
                  </p>
                </section>
                )
              )}

              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Refer &amp; Earn</h2>
                  <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                    Invite friends &amp; earn reward together.
                  </p>
                </div>
                <RoleAwareLink
                  href="/invite-friends"
                  className="flex h-[37px] shrink-0 items-center justify-center gap-2 rounded-[10px] bg-auth-btn px-5 font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
                >
                  + Invite Friends
                </RoleAwareLink>
              </div>

              <section
                aria-label="Referred users"
                className="rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-5 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
              >
                <h3 className="mb-6 font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Referred Users</h3>

                {stats.referredUsers.length === 0 ? (
                  <p className="font-outfit text-sm text-dash-text-quiet">
                    No referrals yet — share your link to get started.
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-white/5">
                    {stats.referredUsers.map((user, index) => (
                      <div
                        key={`${user.name}-${index}`}
                        className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3.5">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 font-outfit text-sm font-bold uppercase text-text-primary">
                            {user.name.slice(0, 1)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-outfit text-[16px] font-medium text-white">{user.name}</p>
                            {isLifterOnly && user.email && (
                              <p className="truncate font-outfit text-[13px] text-dash-text-quiet">{user.email}</p>
                            )}
                            <p className="font-outfit text-[13px] text-dash-text-quiet">{formatDate(user.signedUpAt)}</p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          {isLifterOnly && (
                            <span className="font-outfit text-[16px] font-medium text-white">
                              {user.earnedInr > 0 ? formatInr(user.earnedInr) : '—'}
                            </span>
                          )}
                          <StatusBadge status={user.status === 'converted' ? 'Subscribed' : 'Signed Up'} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
