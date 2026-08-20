'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import { RISE_HOME_URL, LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import {
  fetchRoi,
  formatInr,
  formatInrDelta,
  formatRoiDate,
  SOURCE_META,
  type RoiData,
} from '@/lib/roi';

function StatCard({
  value,
  label,
  valueClassName = 'text-text-primary',
}: {
  value: string;
  label: string;
  valueClassName?: string;
}) {
  return (
    <div className="px-4 py-2 text-center">
      <p className={`text-lg font-bold ${valueClassName}`}>{value}</p>
      <p className="mt-0.5 text-xs text-text-muted">{label}</p>
    </div>
  );
}

function SectionChevron({ open }: { open: boolean }) {
  return (
    <span
      className={`shrink-0 text-text-muted transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
      aria-hidden
    >
      ›
    </span>
  );
}

export default function RoiPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [calcOpen, setCalcOpen] = useState(true);
  const [roi, setRoi] = useState<RoiData | null>(null);
  const [error, setError] = useState<'riser_only' | 'generic' | null>(null);
  const [loading, setLoading] = useState(true);

  // A Lifter should never actually see this page — this only happens when a
  // role-blind redirect sends them here by mistake. Bounce them to their real
  // home instead of leaving them on a dead-end.
  useRedirectAwayIfWrongRole(error === 'riser_only', LIFTER_HOME_URL);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchRoi(ac.signal);
        if (!ac.signal.aborted) setRoi(data);
      } catch (err: unknown) {
        if (ac.signal.aborted) return;
        setError(err instanceof Error && err.message === 'riser_only' ? 'riser_only' : 'generic');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  if (!isLoaded || (isSignedIn && loading)) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">Sign in to view your career ROI.</p>
      </div>
    );
  }

  if (error === 'riser_only') {
    // Redirect is already in flight (see the effect above) — this only ever
    // renders for the brief moment before it completes.
    return (
      <div className="flex h-full items-center justify-center px-8">
        <p className="text-sm text-text-secondary">Redirecting…</p>
      </div>
    );
  }

  if (error || !roi) {
    return (
      <div className="flex h-full items-center justify-center px-8">
        <p className="text-sm text-accent-red" role="alert">
          Could not load your career ROI.
        </p>
      </div>
    );
  }

  const summaryStats = [
    { value: formatInr(roi.totalValueInr), label: 'Total Career Value', valueClassName: 'text-accent-gold' },
    { value: formatInr(roi.thisMonthInr), label: 'This Month', valueClassName: 'text-accent-cyan' },
    {
      value: formatInr(roi.sessionsContributionInr),
      label: 'Sessions Contribution',
      valueClassName: 'text-accent-cyan',
    },
    {
      value: formatInr(roi.milestoneContributionInr),
      label: 'Milestone Contribution',
      valueClassName: 'text-accent-cyan',
    },
  ];

  // Bar widths are relative to the largest source so the chart stays readable.
  const maxBreakdown = Math.max(1, ...roi.breakdown.map((b) => b.valueInr));

  return (
    <div className="px-8 py-7">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-text-primary">Career ROI</h1>
          <p className="mt-1 text-xs text-text-secondary">
            Your career value growth powered by Lyftrr
          </p>
        </div>
        <Link
          href={RISE_HOME_URL}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-white/5"
        >
          <span aria-hidden>←</span>
          Back to Rise
        </Link>
      </header>

      <div className="mb-6 overflow-hidden rounded-card border border-white/[0.06] bg-surface">
        <div className="grid grid-cols-4">
          {summaryStats.map((stat) => (
            <StatCard
              key={stat.label}
              value={stat.value}
              label={stat.label}
              valueClassName={stat.valueClassName}
            />
          ))}
        </div>
      </div>

      {roi.isGated ? (
        <section className="mb-6 rounded-card border border-accent-gold/40 bg-accent-gold/5 px-5 py-6 text-center">
          <h2 className="text-sm font-semibold text-text-primary">
            Unlock your full Career ROI breakdown
          </h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-text-secondary">
            See where your career value comes from and track every milestone, session, and stage gain
            over time.
          </p>
          <Link
            href="/settings-subscription"
            className="mt-4 inline-block rounded-lg bg-accent-gold px-5 py-2 text-sm font-bold text-base transition-opacity hover:opacity-90"
          >
            Upgrade to unlock
          </Link>
        </section>
      ) : (
        <>
          <section className="mb-6 rounded-card border border-white/[0.06] bg-surface px-5 py-4">
            <h2 className="mb-2 text-sm font-semibold text-text-primary">Value Breakdown by Source</h2>
            {roi.breakdown.length > 0 ? (
              <ul className="space-y-4">
                {roi.breakdown.map((item) => {
                  const meta = SOURCE_META[item.source];
                  const pct = Math.round((item.valueInr / maxBreakdown) * 100);
                  return (
                    <li key={item.source}>
                      <div className="mb-2 flex items-center justify-between gap-4">
                        <span className="text-xs text-text-secondary">{item.label}</span>
                        <span className={`shrink-0 text-xs font-semibold ${meta.amountColor}`}>
                          {formatInr(item.valueInr)}
                        </span>
                      </div>
                      <div className="h-4 overflow-hidden rounded-sm bg-divider">
                        <div className={`h-full rounded-sm ${meta.barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs text-text-muted">No career value recorded yet.</p>
            )}
          </section>

          <section className="mb-6 overflow-hidden rounded-card border border-white/[0.06] bg-surface">
            <h2 className="border-b border-white/[0.06] px-5 py-2 text-sm font-semibold text-text-primary">
              Value History
            </h2>
            {roi.history.length > 0 ? (
              <ul>
                {roi.history.map((entry, index) => {
                  const meta = SOURCE_META[entry.source];
                  return (
                    <li
                      key={entry.id}
                      className={[
                        'flex items-center justify-between gap-4 px-5 py-1.5',
                        index < roi.history.length - 1 ? 'border-b border-white/[0.06]' : '',
                      ].join(' ')}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-4">
                        <span className="w-24 shrink-0 text-xs text-text-muted">
                          {formatRoiDate(entry.date)}
                        </span>
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm text-text-primary">{entry.label}</span>
                          <Badge variant={meta.badgeVariant} className="shrink-0">
                            {meta.tag}
                          </Badge>
                        </div>
                      </div>
                      <span className="w-24 shrink-0 text-right text-sm font-semibold text-accent-gold">
                        {formatInrDelta(entry.valueInr)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="px-5 py-4 text-xs text-text-muted">
                No value events in the last 90 days yet. Complete a milestone to start tracking.
              </p>
            )}
          </section>
        </>
      )}

      <section className="overflow-hidden rounded-card border border-white/[0.06] bg-surface">
        <button
          type="button"
          onClick={() => setCalcOpen((prev) => !prev)}
          aria-expanded={calcOpen}
          className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-elevated"
        >
          <h2 className="text-sm font-semibold text-text-primary">
            How is Career Value calculated?
          </h2>
          <SectionChevron open={calcOpen} />
        </button>
        {calcOpen && (
          <div className="border-t border-white/[0.06] px-5 py-4">
            <ul className="space-y-2 text-xs leading-relaxed text-text-secondary">
              <li>
                <span className="font-semibold text-text-primary">Milestone Value</span> — Based on
                market demand for the skill, verified by your Lifter or assessment score.
              </li>
              <li>
                <span className="font-semibold text-text-primary">Session Value</span> — Derived from
                session outcomes, action items completed, and mentor ratings.
              </li>
              <li>
                <span className="font-semibold text-text-primary">Stage Progression</span> — Unlocked
                when you complete all milestones in a stage and advance to the next level.
              </li>
            </ul>
            <p className="mt-3 text-[11px] text-text-muted">
              Values are estimates based on Indian market salary data and may vary by role, location,
              and experience.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
