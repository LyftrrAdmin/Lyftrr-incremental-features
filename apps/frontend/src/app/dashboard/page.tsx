'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth, useUser } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import {
  fetchDashboard,
  formatInrLakhs,
  PLAN_LABEL,
  pulseLimitLabel,
  skillBarColor,
  skillTextColor,
  type DashboardData,
} from '@/lib/dashboard';

function formatHeaderDate() {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function formatRefreshLabel(iso: string): string {
  const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'long' }).format(new Date(iso));
  return `Refreshes ${weekday}`;
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" aria-hidden>
      <path
        d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.34l-4.94 2.37.94-5.5-4-3.9 5.53-.8L10 1.5z"
        className={filled ? 'fill-accent-gold' : 'fill-none stroke-accent-gold'}
        strokeWidth={filled ? 0 : 1.25}
      />
    </svg>
  );
}

function StarRating({ starFill = 5, className = '' }: { starFill?: number; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 ${className}`.trim()}
      aria-label={`${starFill} out of 5 stars`}
    >
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon key={i} filled={i < starFill} />
      ))}
    </span>
  );
}

function UpgradePrompt({ message }: { message: string }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-text-secondary">{message}</p>
      <Link
        href="/settings"
        className="inline-block text-xs font-medium text-accent-cyan hover:underline"
      >
        Upgrade plan →
      </Link>
    </div>
  );
}

export default function DashboardPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const firstName = user?.firstName ?? 'there';
  // Lifters have no dashboard experience yet — they see a Coming Soon screen
  // and the riser-only dashboard fetch is skipped (it would 'riser_only' anyway).
  const isLifter = (user?.publicMetadata?.userType as string | undefined) === 'lifter';

  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || isLifter) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchDashboard(ac.signal);
        if (!ac.signal.aborted) setData(d);
      } catch (err: unknown) {
        if (ac.signal.aborted) return;
        setError(
          err instanceof Error && err.message === 'riser_only'
            ? 'This dashboard is for Risers. Visit your Lifter home instead.'
            : 'Could not load dashboard.',
        );
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, isLifter]);

  if (!isLoaded || (isSignedIn && loading && !data)) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">Sign in to view your dashboard.</p>
      </div>
    );
  }

  if (isLifter) {
    return (
      <div className="flex min-h-full items-center justify-center px-6 py-12">
        <div className="max-w-md rounded-card border border-elevated bg-card p-8 text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-accent-purple/20 bg-accent-purple/10">
            <svg className="h-6 w-6 text-accent-purple" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
            </svg>
          </div>
          <h1 className="font-display text-xl font-bold text-text-primary">Your Lifter dashboard is coming soon</h1>
          <p className="mt-2 text-sm text-text-secondary">
            We&apos;re building your mentee pipeline, impact tracker, and session tools. Your profile is in review — once approved, you&apos;ll be visible to Risers in Connect.
          </p>
          <span className="mt-5 inline-block rounded-lg border border-accent-purple/20 bg-accent-purple/10 px-3 py-1.5 text-xs font-semibold text-accent-purple">
            Coming Soon
          </span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">{error}</p>
      </div>
    );
  }

  const tp = data?.trajectoryProgress;
  const pulseLocked = data?.gates.pulseInsightsLimit === 0 || data?.pulseNudge?.blurred;
  const actionsGated = (data?.trajectoryProgress?.thisWeekActions.length ?? 0) === 0 && data?.plan === 'discover';
  const skillsGated = (data?.trajectoryProgress?.skillProgress.length ?? 0) === 0 && data?.plan === 'discover';

  return (
    <div className="px-8 py-7">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold text-text-primary">
          Welcome back, {firstName} 👋
        </h1>
        <p className="mt-0.5 text-sm text-text-secondary">
          {formatHeaderDate()} · {data ? PLAN_LABEL[data.plan] : '—'}
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3">
        {/* My Trajectory */}
        <section className="rounded-card border border-accent-cyan bg-surface p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-accent-cyan">My Trajectory</h2>
            {tp && (
              <Link href="/dashboardrise" className="text-xs font-medium text-accent-cyan hover:underline">
                View Full →
              </Link>
            )}
          </div>
          {tp ? (
            <>
              <p className="text-base font-bold text-text-primary">{tp.pathName}</p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Stage {tp.currentStageNumber} of {tp.totalStages} — {tp.currentStageName}
              </p>
              <div className="mt-2">
                <div className="h-1.5 overflow-hidden rounded-md bg-divider">
                  <div
                    className="h-full rounded-md bg-accent-cyan transition-all"
                    style={{
                      width: `${Math.max(tp.progressPct, tp.progressPct > 0 ? 4 : 0)}%`,
                    }}
                  />
                </div>
              </div>
              <div className="mb-0.5 mt-1.5 flex justify-between text-xs text-text-muted">
                <span>{tp.progressPct}% complete</span>
              </div>
              <p className="mt-1 text-sm font-medium text-accent-gold">
                Value Unlocked {formatInrLakhs(tp.valueUnlockedInr)} of{' '}
                {formatInrLakhs(tp.valuePotentialInr)}
              </p>
              {tp.nextMilestone && (
                <p className="mt-1 text-xs text-text-secondary">
                  Next: {tp.nextMilestone.name}
                  {tp.nextMilestone.etaLabel ? ` · ${tp.nextMilestone.etaLabel}` : ''}
                </p>
              )}
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-text-secondary">No trajectory yet.</p>
              <Link
                href="/trajectory/options"
                className="inline-block text-xs font-medium text-accent-cyan hover:underline"
              >
                Generate your trajectory →
              </Link>
            </div>
          )}
        </section>

        {/* This Week's Actions */}
        <section className="rounded-card border border-white/[0.06] bg-surface p-4">
          <div className="mb-2 flex items-start justify-between">
            <h2 className="text-sm font-semibold text-text-primary">This Week&apos;s Actions</h2>
            {tp && !actionsGated && (
              <span className="text-xs text-text-muted">
                {formatRefreshLabel(tp.thisWeekActionsRefreshOn)}
              </span>
            )}
          </div>
          {actionsGated ? (
            <UpgradePrompt message="Weekly AI actions unlock on the Rise plan." />
          ) : tp && tp.thisWeekActions.length > 0 ? (
            <ul className="space-y-1.5">
              {tp.thisWeekActions.map((action, index) => (
                <li
                  key={action.id ?? index}
                  className={`flex items-start gap-2 text-sm ${
                    action.completed ? 'text-accent-green' : 'text-text-secondary'
                  }`}
                >
                  <span aria-hidden>{action.completed ? '✅' : '📋'}</span>
                  <span>
                    {action.action}
                    {action.detailLabel ? (
                      <span className="block text-xs text-text-muted">{action.detailLabel}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-secondary">No actions this week yet.</p>
          )}
        </section>

        {/* Skill Progress */}
        <section className="rounded-card border border-white/[0.06] bg-surface p-4">
          <h2 className="mb-2 text-sm font-semibold text-text-primary">
            Skill Progress — Top 3 Skills
          </h2>
          {skillsGated ? (
            <UpgradePrompt message="Skill progress tracking unlocks on the Rise plan." />
          ) : tp && tp.skillProgress.length > 0 ? (
            <ul className="space-y-2">
              {tp.skillProgress.map((skill, i) => (
                <li key={skill.skill} className={i > 0 ? 'mt-3' : ''}>
                  <div className="mb-0.5 flex justify-between text-sm">
                    <span className="text-xs text-text-primary">{skill.skill}</span>
                    <span className={`mr-3 tabular-nums text-xs ${skillTextColor(i)}`}>
                      {skill.acquiredPct}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-md bg-divider">
                    <div
                      className={`h-full rounded-md ${skillBarColor(i)}`}
                      style={{ width: `${skill.acquiredPct}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-secondary">No skill data yet.</p>
          )}
        </section>

        {/* Pulse Insight */}
        <section className="rounded-card border border-accent-purple/40 bg-surface p-4">
          <div className="mb-1.5 flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-accent-purple">
                <span aria-hidden>⚡</span> Pulse Insights
              </p>
              {data?.pulseNudge && !pulseLocked ? (
                <h2 className="mt-1 text-sm font-semibold text-text-primary">
                  {data.pulseNudge.title}
                </h2>
              ) : (
                <h2 className="mt-1 text-sm font-semibold text-text-primary">
                  {pulseLocked ? 'Unlock industry insights' : 'Insights coming soon'}
                </h2>
              )}
            </div>
            <span className="shrink-0 text-xs text-text-muted">
              {data ? pulseLimitLabel(data.gates.pulseInsightsLimit) : ''}
            </span>
          </div>
          {data?.pulseNudge && !pulseLocked ? (
            <>
              <p className="text-xs leading-snug text-text-secondary">{data.pulseNudge.body}</p>
              {data.pulseNudge.tags.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {data.pulseNudge.tags.map((tag) => (
                    <Badge key={tag} variant="cyan" className="px-3 py-1.5">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
            </>
          ) : pulseLocked ? (
            <UpgradePrompt message="Pulse insights are available on Rise and Accelerate plans." />
          ) : (
            <p className="text-xs leading-snug text-text-secondary">
              Personalized career insights will appear here.
            </p>
          )}
        </section>
      </div>

      {/* Recommended Lifters */}
      <section className="mt-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">Recommended Lifters</h2>
          <Link
            href="/connect"
            className="-translate-x-6 text-xs font-medium text-accent-cyan hover:underline"
          >
            Browse All →
          </Link>
        </div>
        {data && data.lifterRecs.length > 0 ? (
          <div className="ml-0 grid w-[99%] grid-cols-3 gap-4">
            {data.lifterRecs.map((lifter) => (
              <article
                key={lifter.lifterId}
                className="flex flex-col rounded-card bg-surface p-5"
              >
                <div className="flex items-start gap-3">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-divider text-sm font-bold text-accent-gold"
                    aria-hidden
                  >
                    {lifter.initials}
                  </div>
                  <div className="min-w-0 flex-1 pl-1.5">
                    <p className="truncate text-sm font-semibold text-text-primary">{lifter.name}</p>
                    <p className="truncate text-xs text-text-secondary">{lifter.headline}</p>
                    <div className="mt-0.5 flex flex-col items-start gap-1">
                      <Badge variant="cyan">{lifter.matchPct}% Match</Badge>
                      <StarRating starFill={5} className="-translate-x-15" />
                    </div>
                  </div>
                </div>
                <Link
                  href={`/lifter/${lifter.lifterId}`}
                  className="mt-4 inline-flex w-full items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium !bg-accent-cyan/20 !text-accent-cyan transition-all hover:!bg-accent-cyan/30"
                >
                  View Profile
                </Link>
              </article>
            ))}
          </div>
        ) : data?.plan === 'discover' ? (
          <UpgradePrompt message="Lifter recommendations unlock on the Rise plan." />
        ) : (
          <p className="text-sm text-text-secondary">No recommendations yet.</p>
        )}
      </section>
    </div>
  );
}
