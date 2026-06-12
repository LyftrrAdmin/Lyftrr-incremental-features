'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth, useUser } from '@/lib/clerk-react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import {
  experienceLabel,
  fetchUserProfile,
  type UserProfile,
} from '@/lib/user-profile';

type SubscriptionStatus =
  | 'created' | 'authenticated' | 'active' | 'pending'
  | 'halted' | 'cancelled' | 'completed' | 'expired' | 'queued';

interface Subscription {
  id: string;
  planSlug: string;
  status: SubscriptionStatus;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  guaranteeStartAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

interface ProfileData {
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
    userType: 'riser' | 'lifter' | 'both';
    plan: string;
  };
  profile: {
    bio: string | null;
    currentRole: string | null;
    currentCompany: string | null;
    yearsExperience: number | null;
    skills: string[];
    targetRole: string | null;
    industry: string | null;
    careerAmbition: string | null;
    linkedinUrl: string | null;
  } | null;
  subscriptions: Subscription[];
}

const PLAN_TIER: Record<string, number> = {
  discover: 0,
  rise: 1,
  'rise-monthly': 1,
  'rise-yearly': 1,
  accelerate: 2,
  'accelerate-monthly': 2,
  'accelerate-yearly': 2,
};

const PLAN_LABEL: Record<string, string> = {
  discover: 'Discover',
  rise: 'Rise',
  'rise-monthly': 'Rise (Monthly)',
  'rise-yearly': 'Rise (Yearly)',
  accelerate: 'Accelerate',
  'accelerate-monthly': 'Accelerate (Monthly)',
  'accelerate-yearly': 'Accelerate (Yearly)',
};

function planTier(slug: string): number {
  return PLAN_TIER[slug] ?? 0;
}

function statusColor(s: SubscriptionStatus): string {
  if (s === 'active') return 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20';
  if (['created', 'authenticated', 'pending', 'queued'].includes(s))
    return 'text-amber-400 bg-amber-400/10 border-amber-400/20';
  return 'text-zinc-500 bg-zinc-800 border-zinc-700';
}

function fmt(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Avatar({ name, url }: { name: string; url: string | null }) {
  if (url) {
    return <img src={url} alt={name} className="w-16 h-16 rounded-2xl object-cover" />;
  }
  const initials = name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 border border-zinc-700 flex items-center justify-center">
      <span className="text-xl font-bold text-white">{initials}</span>
    </div>
  );
}

function RoleBadge({ type }: { type: 'riser' | 'lifter' | 'both' }) {
  const map = {
    riser: { label: 'Riser', cls: 'text-accent-cyan bg-accent-cyan/10 border-accent-cyan/20' },
    lifter: { label: 'Lifter', cls: 'text-accent-purple bg-accent-purple/10 border-accent-purple/20' },
    both: { label: 'Riser & Lifter', cls: 'text-amber-400 bg-amber-400/10 border-amber-400/20' },
  };
  const { label, cls } = map[type];
  return (
    <span className={`inline-block text-xs font-semibold border rounded-lg px-2.5 py-1 ${cls}`}>
      {label}
    </span>
  );
}

const ACTIVE_STATUSES: SubscriptionStatus[] = ['active', 'authenticated', 'created', 'pending', 'queued'];

export default function ProfilePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user: clerkUser } = useUser();
  const [data, setData] = useState<ProfileData | null>(null);
  const [careerProfile, setCareerProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const accountRes = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me`, {
          signal: ac.signal,
        });
        if (ac.signal.aborted) return;
        if (!accountRes.ok) {
          setError('Could not load profile.');
          return;
        }
        setData((await accountRes.json()) as ProfileData);

        try {
          const profile = await fetchUserProfile(ac.signal);
          if (!ac.signal.aborted) setCareerProfile(profile);
        } catch {
          // Fall back to legacy /me profile fields when /me/profile is unavailable.
        }
      } catch {
        if (!ac.signal.aborted) setError('Could not load profile.');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  if (!isLoaded || (isSignedIn && loading && !data)) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-zinc-500">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-zinc-400">Sign in to view your profile.</p>
      </div>
    );
  }

  const currentPlan = data?.user.plan ?? 'discover';
  const currentTier = planTier(currentPlan);

  const upgradeOptions: { slug: string; label: string }[] = [];
  if (currentTier < 1) upgradeOptions.push({ slug: 'rise-monthly', label: 'Rise' });
  if (currentTier < 2) upgradeOptions.push({ slug: 'accelerate-monthly', label: 'Accelerate' });

  const activeSubs = (data?.subscriptions ?? []).filter(s => ACTIVE_STATUSES.includes(s.status));
  const historicalSubs = (data?.subscriptions ?? []).filter(s => !ACTIVE_STATUSES.includes(s.status));

  return (
    <div className="px-6 py-10">
      <div className="mx-auto max-w-3xl space-y-8">

        <div>
          <p className="text-[11px] text-zinc-600 uppercase tracking-widest mb-1">Account</p>
          <h1 className="text-2xl font-bold text-white">My Profile</h1>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {/* Profile header */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
          <div className="flex items-start gap-5">
            <Avatar
              name={careerProfile?.name ?? data?.user.name ?? clerkUser?.fullName ?? 'U'}
              url={
                careerProfile?.photoUrl ??
                data?.user.avatarUrl ??
                clerkUser?.imageUrl ??
                null
              }
            />
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-bold text-white leading-tight">
                {careerProfile?.name ?? data?.user.name ?? clerkUser?.fullName ?? '—'}
              </h2>
              <p className="text-sm text-zinc-400 mt-0.5 truncate">
                {data?.user.email ?? clerkUser?.primaryEmailAddress?.emailAddress ?? '—'}
              </p>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                {(careerProfile?.userType ?? data?.user.userType) && (
                  <RoleBadge type={careerProfile?.userType ?? data!.user.userType} />
                )}
                <span className="inline-block text-xs font-semibold text-zinc-400 bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1 capitalize">
                  {PLAN_LABEL[currentPlan] ?? currentPlan}
                </span>
              </div>
            </div>
            <Link
              href="/settings/account"
              className="shrink-0 text-xs font-semibold text-accent-cyan hover:opacity-80 transition-opacity"
            >
              Edit →
            </Link>
          </div>

          {/* Career info */}
          {(careerProfile ?? data?.profile) && (
            <div className="mt-5 pt-5 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  label: 'Current Role',
                  value: careerProfile?.currentRole ?? data?.profile?.currentRole,
                },
                {
                  label: 'Company',
                  value: careerProfile?.currentCompany ?? data?.profile?.currentCompany,
                },
                {
                  label: 'Industry',
                  value: careerProfile?.industry ?? data?.profile?.industry,
                },
                {
                  label: 'Function',
                  value: careerProfile?.function ?? null,
                },
                {
                  label: 'Experience',
                  value: careerProfile?.yearsExperience
                    ? experienceLabel(careerProfile.yearsExperience)
                    : data?.profile?.yearsExperience != null
                      ? String(data.profile.yearsExperience)
                      : null,
                },
                {
                  label: 'Target Role',
                  value: careerProfile?.targetRole ?? data?.profile?.targetRole,
                },
              ].map(({ label, value }) =>
                value ? (
                  <div key={label}>
                    <p className="text-[11px] text-zinc-600 uppercase tracking-widest">{label}</p>
                    <p className="text-sm text-white mt-0.5">{value}</p>
                  </div>
                ) : null
              )}
              {(careerProfile?.careerAmbition ?? data?.profile?.careerAmbition) && (
                <div className="sm:col-span-2">
                  <p className="text-[11px] text-zinc-600 uppercase tracking-widest">Career Goal</p>
                  <p className="text-sm text-zinc-300 mt-0.5 leading-relaxed">
                    {careerProfile?.careerAmbition ?? data?.profile?.careerAmbition}
                  </p>
                </div>
              )}
              {(careerProfile?.bio ?? data?.profile?.bio) && (
                <div className="sm:col-span-2">
                  <p className="text-[11px] text-zinc-600 uppercase tracking-widest">Bio</p>
                  <p className="text-sm text-zinc-300 mt-0.5 leading-relaxed">
                    {careerProfile?.bio ?? data?.profile?.bio}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Skills */}
          {((careerProfile?.skills.length ?? 0) > 0 || (data?.profile?.skills?.length ?? 0) > 0) && (
            <div className="mt-5 pt-5 border-t border-zinc-800">
              <p className="text-[11px] text-zinc-600 uppercase tracking-widest mb-2">Skills</p>
              <div className="flex flex-wrap gap-2">
                {(careerProfile?.skills ?? data?.profile?.skills ?? []).map((skill) => (
                  <span
                    key={skill}
                    className="text-xs text-zinc-300 bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* LinkedIn (legacy /me payload only) */}
          {data?.profile?.linkedinUrl && (
            <div className="mt-5 pt-5 border-t border-zinc-800">
              <a
                href={data.profile.linkedinUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-accent-cyan hover:opacity-80 transition-opacity"
              >
                LinkedIn Profile →
              </a>
            </div>
          )}
        </div>

        {/* Subscription section */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-white">Subscriptions</h2>
            {upgradeOptions.length > 0 && (
              <div className="flex items-center gap-2">
                {upgradeOptions.map((opt) => (
                  <Link
                    key={opt.slug}
                    href={`/checkout?plan=${opt.slug}&returnTo=/profile`}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-accent-cyan text-black hover:opacity-90 transition-opacity"
                  >
                    Upgrade to {opt.label}
                  </Link>
                ))}
              </div>
            )}
          </div>

          {activeSubs.length === 0 && !data ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center">
              <p className="text-sm text-zinc-500 mb-4">You&apos;re on the free Discover plan.</p>
              <div className="flex items-center justify-center gap-3 flex-wrap">
                <Link
                  href="/checkout?plan=rise-monthly&returnTo=/profile"
                  className="text-sm font-semibold px-4 py-2 rounded-xl bg-accent-cyan text-black hover:opacity-90 transition-opacity"
                >
                  Upgrade to Rise — ₹499/mo
                </Link>
                <Link
                  href="/checkout?plan=accelerate-monthly&returnTo=/profile"
                  className="text-sm font-semibold px-4 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white hover:border-zinc-500 transition-colors"
                >
                  Upgrade to Accelerate — ₹999/mo
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {activeSubs.map((sub) => (
                <div key={sub.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl px-5 py-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {PLAN_LABEL[sub.planSlug] ?? sub.planSlug}
                      </p>
                      {sub.currentPeriodStart && sub.currentPeriodEnd && (
                        <p className="text-xs text-zinc-500 mt-0.5">
                          {fmt(sub.currentPeriodStart)} → {fmt(sub.currentPeriodEnd)}
                        </p>
                      )}
                      {sub.guaranteeStartAt && (
                        <p className="text-xs text-zinc-600 mt-0.5">
                          30-day guarantee started {fmt(sub.guaranteeStartAt)}
                        </p>
                      )}
                    </div>
                    <span className={`text-xs font-semibold border rounded-lg px-2.5 py-1 capitalize shrink-0 ${statusColor(sub.status)}`}>
                      {sub.status}
                    </span>
                  </div>
                  {sub.status === 'active' && planTier(sub.planSlug) < 2 && (
                    <div className="mt-3 pt-3 border-t border-zinc-800 flex items-center gap-3">
                      <Link
                        href="/checkout?plan=accelerate-monthly&returnTo=/profile"
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-accent-cyan text-black hover:opacity-90 transition-opacity"
                      >
                        Upgrade to Accelerate
                      </Link>
                      <p className="text-xs text-zinc-600">Unlock unlimited sessions + priority matching</p>
                    </div>
                  )}
                </div>
              ))}

              {/* History toggle */}
              {historicalSubs.length > 0 && (
                <div>
                  <button
                    onClick={() => setShowHistory(v => !v)}
                    className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors mt-1"
                  >
                    {showHistory ? 'Hide' : `Show`} {historicalSubs.length} cancelled / expired record{historicalSubs.length !== 1 ? 's' : ''}
                  </button>
                  {showHistory && (
                    <div className="space-y-2 mt-3">
                      {historicalSubs.map((sub) => (
                        <div key={sub.id} className="bg-zinc-900/50 border border-zinc-800/60 rounded-xl px-4 py-3 flex items-center justify-between gap-4">
                          <div>
                            <p className="text-xs font-medium text-zinc-400">
                              {PLAN_LABEL[sub.planSlug] ?? sub.planSlug}
                            </p>
                            <p className="text-[11px] text-zinc-600 mt-0.5">{fmt(sub.createdAt)}</p>
                          </div>
                          <span className="text-[11px] font-semibold border rounded-lg px-2 py-0.5 capitalize text-zinc-500 bg-zinc-800 border-zinc-700">
                            {sub.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Current plan = top tier */}
        {currentTier >= 2 && (
          <div className="bg-gradient-to-r from-accent-cyan/10 to-accent-purple/10 border border-accent-cyan/20 rounded-2xl px-5 py-4 text-center">
            <p className="text-sm font-semibold text-white">You&apos;re on Accelerate — the top plan</p>
            <p className="text-xs text-zinc-500 mt-1">All features unlocked. Priority matching active.</p>
          </div>
        )}

      </div>
    </div>
  );
}
