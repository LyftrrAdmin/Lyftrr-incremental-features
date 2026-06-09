'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';

const SUMMARY_STATS = [
  { value: 'Rs 1,20,000', label: 'Total Career Value', valueClassName: 'text-accent-gold' },
  { value: 'Rs 35,000', label: 'This Month', valueClassName: 'text-[#4ECDC4]' },
  { value: 'Rs 45,000', label: 'Sessions Contribution', valueClassName: 'text-[#4ECDC4]' },
  { value: 'Rs 75,000', label: 'Milestone Contribution', valueClassName: 'text-[#4ECDC4]' },
];

const VALUE_BREAKDOWN = [
  {
    label: 'Milestone Completions',
    amount: 'Rs 75,000',
    pct: 75,
    color: 'bg-accent-gold',
    amountColor: 'text-accent-gold',
  },
  {
    label: 'Session Outcomes',
    amount: 'Rs 30,000',
    pct: 40,
    color: 'bg-[#4ECDC4]',
    amountColor: 'text-[#4ECDC4]',
  },
  {
    label: 'Stage Progression',
    amount: 'Rs 15,000',
    pct: 20,
    color: 'bg-accent-purple',
    amountColor: 'text-accent-purple',
  },
];

type HistoryTag = 'Milestone' | 'Session' | 'Stage';

const VALUE_HISTORY: { date: string; title: string; tag: HistoryTag; amount: string }[] = [
  { date: '18 Apr 2026', title: 'SQL Basics Milestone', tag: 'Milestone', amount: '+Rs 15,000' },
  { date: '15 Apr 2026', title: 'Session with Arun K.', tag: 'Session', amount: '+Rs 15,000' },
  { date: '10 Apr 2026', title: 'Product Analytics Tools Milestone', tag: 'Milestone', amount: '+Rs 15,000' },
  { date: '5 Apr 2026', title: 'Session with Meera S.', tag: 'Session', amount: '+Rs 15,000' },
  { date: '28 Mar 2026', title: 'Stage 1 Completed', tag: 'Stage', amount: '+Rs 15,000' },
  { date: '20 Mar 2026', title: 'User Research Milestone', tag: 'Milestone', amount: '+Rs 15,000' },
  { date: '15 Mar 2026', title: 'Session with Arun K.', tag: 'Session', amount: '+Rs 15,000' },
];

const TAG_VARIANT: Record<HistoryTag, 'green' | 'cyan' | 'purple'> = {
  Milestone: 'green',
  Session: 'cyan',
  Stage: 'purple',
};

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
        <p className="text-sm text-text-secondary">Sign in to view your career ROI.</p>
      </div>
    );
  }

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
          href="/dashboardrise"
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-white/5"
        >
          <span aria-hidden>←</span>
          Back to Rise
        </Link>
      </header>

      <div className="mb-6 overflow-hidden rounded-card border border-white/[0.06] bg-[#2D2D30]">
        <div className="grid grid-cols-4">
          {SUMMARY_STATS.map((stat) => (
            <StatCard
              key={stat.label}
              value={stat.value}
              label={stat.label}
              valueClassName={stat.valueClassName}
            />
          ))}
        </div>
      </div>

      <section className="mb-6 rounded-card border border-white/[0.06] bg-[#2D2D30] px-5 py-4">
        <h2 className="mb-2 text-sm font-semibold text-text-primary">Value Breakdown by Source</h2>
        <ul className="space-y-4">
          {VALUE_BREAKDOWN.map((item, index) => (
            <li
              key={item.label}
              className={
                index === 0 ? 'mt-0.5' : index === 1 ? '-mt-1' : index === 2 ? '-mt-1' : ''
              }
            >
              <div className="mb-2 flex items-center justify-between gap-4">
                <span className="text-xs text-text-secondary">{item.label}</span>
                <span className={`shrink-0 text-xs font-semibold ${item.amountColor}`}>{item.amount}</span>
              </div>
              <div className="h-4 overflow-hidden rounded-sm bg-[#3A3A3D]">
                <div
                  className={`h-full rounded-sm ${item.color}`}
                  style={{ width: `${item.pct}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-6 overflow-hidden rounded-card border border-white/[0.06] bg-[#2D2D30]">
        <h2 className="border-b border-white/[0.06] px-5 py-2 text-sm font-semibold text-text-primary">
          Value History
        </h2>
        <ul>
          {VALUE_HISTORY.map((entry, index) => (
            <li
              key={`${entry.date}-${entry.title}`}
              className={[
                'flex items-center justify-between gap-4 px-5 py-1.5',
                index < VALUE_HISTORY.length - 1 ? 'border-b border-white/[0.06]' : '',
              ].join(' ')}
            >
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <span className="w-24 shrink-0 text-xs text-text-muted">{entry.date}</span>
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm text-text-primary">{entry.title}</span>
                  <Badge variant={TAG_VARIANT[entry.tag]} className="shrink-0">
                    {entry.tag}
                  </Badge>
                </div>
              </div>
              <span className="w-24 shrink-0 text-right text-sm font-semibold text-accent-gold">
                {entry.amount}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="overflow-hidden rounded-card border border-white/[0.06] bg-[#2D2D30]">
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
