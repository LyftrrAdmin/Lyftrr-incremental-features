'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { StatCard } from '@/components/ui/StatCard';
import {
  fetchLifterEarnings,
  fetchLifterPayouts,
  type LifterEarnings,
  type LifterEarningsSession,
  type LifterEarningsDisplayStatus,
  type LifterPayouts,
} from '@/lib/lifter-earnings';

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

function formatDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
    time: d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase(),
  };
}

function MoneyIcon() {
  return (
    <svg className="h-[22px] w-[22px] text-white" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="2.5" y="6" width="19" height="12" rx="2" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

function EscrowIcon() {
  return (
    <svg className="h-[22px] w-[22px] text-white" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 3l7 3v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M9.5 12l2 2 3.5-4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className="h-[22px] w-[22px] text-white" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.3" />
      <path d="M12 7v5l3.5 2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckCircleIcon() {
  return (
    <svg className="h-[22px] w-[22px] text-white" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8.5 12.5l2.3 2.3L16 9.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg className="h-4 w-4 text-dash-earnings-icon-muted" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3 9h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

const FILTER_TABS = ['All', 'Completed', 'In Escrow', 'Pending'] as const;
type FilterTab = (typeof FILTER_TABS)[number];

const FILTER_TO_DISPLAY_STATUS: Record<FilterTab, LifterEarningsDisplayStatus | null> = {
  All: null,
  Completed: 'completed',
  'In Escrow': 'in_escrow',
  Pending: 'pending',
};

const STATUS_PILL_STYLE: Record<LifterEarningsDisplayStatus, { className: string; label: string }> = {
  in_escrow: { className: 'bg-[rgba(43,127,255,0.2)] text-dash-earnings-escrow-text', label: 'In Escrow' },
  completed: { className: 'bg-[rgba(22,243,162,0.1)] text-brand-green', label: 'Completed' },
  pending: { className: 'bg-dash-badge-gold/15 text-dash-badge-gold', label: 'Pending' },
  failed: { className: 'bg-dash-badge-red/15 text-dash-badge-red', label: 'Failed' },
};

function EarningsStatusPill({ status }: { status: LifterEarningsDisplayStatus }) {
  const { className, label } = STATUS_PILL_STYLE[status];
  return (
    <span className={`inline-flex h-6 items-center rounded-full px-3 font-outfit text-xs font-medium ${className}`}>
      {label}
    </span>
  );
}

function TransactionsTable({ rows }: { rows: LifterEarningsSession[] }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-[14px] border border-[rgba(255,255,255,0.1)] bg-dash-panel-bg py-16 text-center">
        <p className="font-urbanist text-sm text-dash-text-faint">No transactions in this filter yet.</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden overflow-x-auto rounded-[14px] border border-[rgba(255,255,255,0.1)] bg-dash-panel-bg">
      <table className="w-full min-w-[900px] text-left">
        <thead>
          <tr className="bg-dash-earnings-table-header-bg font-outfit text-xs font-medium uppercase tracking-[0.6px] text-dash-calendar-chevron">
            <th className="px-6 py-4">Date &amp; Time</th>
            <th className="px-6 py-4">Riser</th>
            <th className="px-6 py-4">Session</th>
            <th className="px-6 py-4">Gross</th>
            <th className="px-6 py-4">Net</th>
            <th className="px-6 py-4">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const { date, time } = formatDateTime(r.created_at);
            return (
              <tr key={r.id} className="border-t border-[rgba(255,255,255,0.05)]">
                <td className="px-6 py-5">
                  <div className="flex items-center gap-2">
                    <CalendarIcon />
                    <div>
                      <p className="font-outfit text-sm text-white">{date}</p>
                      <p className="font-outfit text-xs text-dash-calendar-chevron">{time}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className="flex items-center gap-2.5">
                    {r.riser_avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.riser_avatar_url} alt={r.riser_name} className="h-[30px] w-[30px] rounded-full object-cover" />
                    ) : (
                      <div className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-dash-icon-bg text-[11px] font-semibold uppercase text-white">
                        {r.riser_name.split(' ').map((n) => n[0]).join('')}
                      </div>
                    )}
                    <span className="font-outfit text-sm font-medium text-auth-text">{r.riser_name}</span>
                  </div>
                </td>
                <td className="px-6 py-5 font-outfit text-sm text-white">{r.session_topic}</td>
                <td className="px-6 py-5">
                  <span className="brand-gradient-text font-outfit text-sm font-semibold">{formatInr(r.amount_paise)}</span>
                </td>
                <td className="px-6 py-5">
                  <span className="brand-gradient-text font-outfit text-sm font-semibold">{formatInr(r.lifter_payout_paise)}</span>
                </td>
                <td className="px-6 py-5">
                  <EarningsStatusPill status={r.display_status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function EarningsOverview({ earnings, payouts }: { earnings: LifterEarnings; payouts: LifterPayouts }) {
  const [filter, setFilter] = useState<FilterTab>('All');

  const filteredRows = useMemo(() => {
    const target = FILTER_TO_DISPLAY_STATUS[filter];
    if (!target) return earnings.sessions;
    return earnings.sessions.filter((s) => s.display_status === target);
  }, [earnings.sessions, filter]);

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={<MoneyIcon />} label="Total Earned" value={formatInr(earnings.summary.total_earned_paise)} />
        <StatCard icon={<EscrowIcon />} label="In Escrow" value={formatInr(earnings.summary.in_escrow_paise)} />
        <StatCard icon={<ClockIcon />} label="Pending Payout" value={formatInr(payouts.summary.pending_payout_paise)} />
        <StatCard icon={<CheckCircleIcon />} label="Paid Out" value={formatInr(payouts.summary.paid_out_paise)} />
      </div>

      <div
        role="tablist"
        aria-label="Filter transactions"
        className="relative mt-6 inline-flex h-[42px] w-[340px] items-center rounded-[15px] bg-black p-1.5 shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3)]"
      >
        <div
          className="brand-gradient-bg pointer-events-none absolute bottom-1.5 left-1.5 top-1.5 w-[calc((100%-0.75rem)/4)] rounded-[10px] transition-transform duration-300 ease-in-out"
          style={{ transform: `translateX(${FILTER_TABS.indexOf(filter) * 100}%)` }}
          aria-hidden
        />
        {FILTER_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={filter === tab}
            onClick={() => setFilter(tab)}
            className={`relative z-10 flex-1 px-1 font-outfit text-sm font-medium transition-colors ${
              filter === tab ? 'text-dash-tab-active-text' : 'text-dash-tab-inactive-text'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="mt-6 rounded-[10px] bg-dash-earnings-banner-bg px-5 py-4">
        <p className="font-outfit text-sm font-semibold text-dash-tag-teal-text">
          Per-session: Gross ₹2,500 − Platform fee 15% (₹375) = Net payout ₹2,125
        </p>
        <p className="mt-1 font-outfit text-xs text-dash-earnings-caption">
          Funds held in escrow for 48 hours after session completion before release.
        </p>
      </div>

      <div className="mt-6">
        <TransactionsTable rows={filteredRows} />
      </div>
    </>
  );
}

export default function LifterPaymentsPage() {
  const [earnings, setEarnings] = useState<LifterEarnings | null>(null);
  const [payouts, setPayouts] = useState<LifterPayouts | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      setOverviewLoading(true);
      setOverviewError(null);
      try {
        const [earningsRes, payoutsRes] = await Promise.all([
          fetchLifterEarnings(ac.signal),
          fetchLifterPayouts(ac.signal),
        ]);
        if (ac.signal.aborted) return;
        setEarnings(earningsRes);
        setPayouts(payoutsRes);
      } catch {
        if (ac.signal.aborted) return;
        setOverviewError('Could not load your earnings. Try refreshing.');
      } finally {
        if (!ac.signal.aborted) setOverviewLoading(false);
      }
    })();
    return () => ac.abort();
  }, []);

  return (
    <>
      <LifterTopBar />
      <main className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="font-outfit text-[30px] font-semibold text-white">Earnings</h1>
            <p className="mt-1 font-outfit text-[18px] text-dash-text-faint">Track your earnings &amp; Payouts</p>
          </div>
          <p className="font-outfit text-[18px] text-dash-text-faint">
            <Link href="/dashboardlifter" className="hover:text-auth-text">
              Home
            </Link>{' '}
            &gt;&gt; Earnings
          </p>
        </div>

        {overviewLoading ? (
          <p className="font-urbanist text-sm text-dash-text-quiet">Loading…</p>
        ) : overviewError || !earnings || !payouts ? (
          <p className="font-urbanist text-sm text-dash-badge-red">{overviewError ?? 'Something went wrong.'}</p>
        ) : (
          <EarningsOverview earnings={earnings} payouts={payouts} />
        )}

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
          <div>
            <h2 className="font-outfit text-lg font-semibold text-auth-text">Payout Account</h2>
            <p className="mt-1 font-urbanist text-sm text-dash-text-faint">
              Manage where your earnings get sent from Settings &gt; Payment Methods.
            </p>
          </div>
          <Link
            href="/settings-payment-methods"
            className="brand-gradient-bg shrink-0 rounded-[10px] px-5 py-2.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            Manage Payout Account
          </Link>
        </div>
      </main>
    </>
  );
}
