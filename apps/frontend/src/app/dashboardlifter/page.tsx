'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { StatCard } from '@/components/ui/StatCard';
import { EarningsAreaChart } from '@/components/ui/EarningsAreaChart';
import { RecommendedRiserCard } from '@/components/ui/RecommendedRiserCard';
import { useUser } from '@/lib/clerk-react';
import { getPostAuthRedirectForUser } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import {
  fetchLifterMe,
  fetchLifterDashboard,
  type LifterMe,
  type LifterDashboardSummary,
  type VerificationState,
} from '@/lib/lifter-me';
import { fetchLifterEarnings, type LifterEarnings, type LifterEarningsMonthsRange } from '@/lib/lifter-earnings';
import {
  fetchSkillsInDemand,
  fetchRecommendedRisers,
  type SkillInDemand,
  type RecommendedRiser,
} from '@/lib/lifter-dashboard-extras';
import { sendConnectRequest } from '@/lib/peer-connect';

function formatRequestedFor(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  const now = new Date();
  const dayDiff = Math.round(
    (new Date(date.toDateString()).getTime() - new Date(now.toDateString()).getTime()) / 86_400_000,
  );
  const dayLabel = dayDiff === 0 ? 'Today' : dayDiff === 1 ? 'Tomorrow' : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const time = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  return `${dayLabel} . ${time}`;
}

function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

const STATUS_COPY: Record<VerificationState, { badge: string; heading: string; body: string }> = {
  pending: {
    badge: 'Pending',
    heading: "You're in the queue",
    body: 'Your application has been received and is waiting for a team member to start reviewing it.',
  },
  under_review: {
    badge: 'Under Review',
    heading: 'A team member is reviewing your profile',
    body: "We're actively verifying your background and experience. We'll notify you as soon as a decision is made.",
  },
  changes_requested: {
    badge: 'Needs Changes',
    heading: 'A few changes are needed',
    body: 'Our team reviewed your application and asked for some changes before it can be approved. See the feedback below.',
  },
  approved: {
    badge: 'Approved',
    heading: "You're approved!",
    body: 'Your profile is now visible to Risers in Connect. Great work — sessions can start coming in.',
  },
  rejected: {
    badge: 'Not Approved',
    heading: 'Your application was not approved',
    body: "Your application didn't meet our verification requirements this time. See the feedback below.",
  },
};

const STATUS_BADGE_STYLE: Record<VerificationState, string> = {
  pending: 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
  under_review: 'bg-dash-tag-blue-bg text-dash-tag-blue-text border-dash-tag-blue-text/30',
  changes_requested: 'bg-dash-tag-blue-bg text-dash-tag-blue-text border-dash-tag-blue-text/30',
  approved: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
  rejected: 'bg-dash-badge-red/15 text-dash-badge-red border-dash-badge-red/30',
};

function PlayIcon() {
  return (
    <svg className="h-[22px] w-[22px] text-white" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 4l14 8-14 8V4Z" fill="currentColor" />
    </svg>
  );
}

function PeopleIcon() {
  return (
    <svg className="h-[22px] w-[22px] text-white" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="17" cy="9" r="2.3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M15.5 13.3c2.3.4 4 2.4 4.5 5.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function WalletIcon() {
  return (
    <svg className="h-[22px] w-[22px] text-white" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="6" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3 10h18" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="16" cy="14" r="1.3" fill="currentColor" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg className="h-[22px] w-[22px] text-white" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2.5l2.96 6.01 6.64.96-4.8 4.68 1.13 6.61L12 17.6l-5.93 3.16 1.13-6.61-4.8-4.68 6.64-.96L12 2.5z" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg className="h-4 w-4 text-dash-text-faint" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function UpcomingSessionsPanel({ sessions }: { sessions: LifterDashboardSummary['upcoming_sessions'] }) {
  return (
    <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
      <div className="flex items-center justify-between">
        <h2 className="font-outfit text-2xl font-semibold text-auth-text">Upcoming Sessions</h2>
        <Link href="/dashboardlifter/sessions-upcoming" className="font-outfit text-[20px] font-medium text-dash-link-teal">
          View All →
        </Link>
      </div>
      {sessions.length === 0 ? (
        <p className="mt-3 font-urbanist text-sm text-dash-text-quiet">Nothing scheduled yet.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2.5">
          {sessions.map((s) => (
            <li key={s.session_id}>
              <Link
                href="/dashboardlifter/sessions-upcoming"
                className="flex items-center gap-3 rounded-[14px] px-2 py-2 transition-colors hover:bg-white/5"
              >
                <span className="flex h-[51px] w-[51px] shrink-0 items-center justify-center rounded-full bg-dash-icon-bg">
                  <PlayIcon />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-outfit text-[20px] font-medium text-auth-text">{s.topic}</span>
                    <span className="rounded-md bg-dash-match-badge-bg px-2 py-0.5 font-outfit text-sm text-dash-match-pct-text">
                      {formatRequestedFor(s.scheduled_at)}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate font-outfit text-sm text-dash-text-role">{s.riser_name}</span>
                </span>
                <ChevronIcon />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SkillsInDemandPanel({ skills }: { skills: SkillInDemand[] }) {
  return (
    <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
      <h2 className="flex items-center gap-2 font-outfit text-2xl font-semibold text-auth-text">
        <span aria-hidden>⚡</span> Skills in Demand
      </h2>
      {skills.length === 0 ? (
        <p className="mt-3 font-urbanist text-sm text-dash-text-quiet">
          Not enough search activity yet to show trends.
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-6">
          {skills.map((skill) => (
            <div key={skill.skill_key}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-outfit text-[20px] font-medium text-auth-text">{skill.label}</span>
                <span className="whitespace-nowrap font-outfit text-sm text-dash-text-role">
                  {skill.search_count} search{skill.search_count === 1 ? '' : 'es'}
                </span>
              </div>
              <div className="dash-skill-track-gradient-bg mt-2 h-[6px] w-full overflow-hidden rounded-full">
                <div
                  className="brand-gradient-bg h-full rounded-full"
                  style={{ width: `${Math.round((skill.search_count / Math.max(...skills.map((s) => s.search_count), 1)) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const SNAPSHOT_RANGE_OPTIONS: { value: LifterEarningsMonthsRange; label: string }[] = [
  { value: 3, label: 'Last 3 Months' },
  { value: 6, label: 'Last 6 Months' },
  { value: 12, label: 'Last 12 Months' },
];

/** Hand-rolled dropdown (button + absolute panel + click-outside-to-close),
 * following the same convention as components/ui/AccountMenu.tsx — this app
 * doesn't use native <select> for pill-style pickers like this one. */
function EarningsRangeDropdown({
  value,
  onChange,
}: {
  value: LifterEarningsMonthsRange;
  onChange: (months: LifterEarningsMonthsRange) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selected = SNAPSHOT_RANGE_OPTIONS.find((o) => o.value === value) ?? SNAPSHOT_RANGE_OPTIONS[1]!;

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Select earnings snapshot range"
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-full bg-dash-input-bg px-4 py-2 font-outfit text-sm text-dash-text-role"
      >
        {selected.label}
        <svg
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden
        >
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 z-20 mt-2 w-40 rounded-xl border-[0.5px] border-dash-panel-border bg-dash-panel-bg py-1 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
          {SNAPSHOT_RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
              className={`flex w-full items-center px-4 py-2 text-left font-outfit text-sm transition-colors hover:bg-white/5 ${
                option.value === value ? 'text-auth-text' : 'text-dash-text-quiet'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DashboardLifterPage() {
  const { user } = useUser();
  const [data, setData] = useState<LifterMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [summary, setSummary] = useState<LifterDashboardSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  const [earnings, setEarnings] = useState<LifterEarnings | null>(null);
  const [snapshotMonths, setSnapshotMonths] = useState<LifterEarningsMonthsRange>(6);
  const [skillsInDemand, setSkillsInDemand] = useState<SkillInDemand[] | null>(null);
  const [recommendedRisers, setRecommendedRisers] = useState<RecommendedRiser[] | null>(null);
  const [connectingRiserId, setConnectingRiserId] = useState<string | null>(null);
  const [connectedRiserIds, setConnectedRiserIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const me = await fetchLifterMe(ac.signal);
        if (ac.signal.aborted) return;
        setData(me);
      } catch (err) {
        if (ac.signal.aborted) return;
        // Never surface the raw backend error code — 'lifter_only' in particular means a
        // non-Lifter (e.g. a Riser) landed on this page by mistake; redirect them to their
        // real home below instead of showing anything at all.
        setError(err instanceof Error ? err.message : 'unknown_error');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    void (async () => {
      setSummaryLoading(true);
      try {
        const result = await fetchLifterDashboard(ac.signal);
        if (!ac.signal.aborted) setSummary(result);
      } catch {
        // Non-fatal — stat cards/panels just stay hidden below.
      } finally {
        if (!ac.signal.aborted) setSummaryLoading(false);
      }
    })();
    void (async () => {
      try {
        const result = await fetchSkillsInDemand(4, ac.signal);
        if (!ac.signal.aborted) setSkillsInDemand(result);
      } catch {
        // Non-fatal — the Skills in Demand panel just stays hidden.
      }
    })();
    void (async () => {
      try {
        const result = await fetchRecommendedRisers(4, ac.signal);
        if (!ac.signal.aborted) setRecommendedRisers(result);
      } catch {
        // Non-fatal — the Recommended Risers carousel just stays hidden.
      }
    })();
    return () => ac.abort();
  }, []);

  // Separate effect (keyed on the range picker) so switching 3/6/12 months just
  // refetches the Earning Snapshot section without re-running everything above.
  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      try {
        const result = await fetchLifterEarnings(ac.signal, snapshotMonths);
        if (!ac.signal.aborted) setEarnings(result);
      } catch {
        // Non-fatal — the Earning Snapshot section just stays hidden.
      }
    })();
    return () => ac.abort();
  }, [snapshotMonths]);

  async function handleConnect(riserId: string) {
    if (connectingRiserId) return;
    setConnectingRiserId(riserId);
    try {
      await sendConnectRequest(riserId);
      setConnectedRiserIds((prev) => new Set(prev).add(riserId));
    } catch {
      // Best-effort — the button just stays actionable so the Lifter can retry.
      // (Peer-connect requests currently require a Riser/Both-type caller — a
      // Lifter-only account will see this fail; flagged separately.)
    } finally {
      setConnectingRiserId(null);
    }
  }

  // A non-Lifter should never actually see this page — this only happens when a
  // role-blind redirect sends them here by mistake. Bounce them to their real home
  // instead of leaving them on a dead-end with a raw backend error code.
  useRedirectAwayIfWrongRole(error === 'lifter_only', getPostAuthRedirectForUser(user));

  const isApproved = data?.verification.status === 'approved';

  return (
    <div className="min-h-screen bg-dash-header-bg">
      <LifterTopBar />
      <main className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6 lg:px-8">
        {loading ? (
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        ) : error === 'lifter_only' ? (
          // Redirect is already in flight (see the effect above) — this only ever
          // renders for the brief moment before it completes.
          <p className="font-outfit text-sm text-dash-text-quiet">Redirecting…</p>
        ) : error || !data ? (
          <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
            <p className="font-outfit text-sm text-dash-text-quiet">Could not load your dashboard. Please try again.</p>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="font-outfit text-[30px] font-semibold text-dash-text-dim">
                {greetingForNow()}, {data.name.split(' ')[0]} <span aria-hidden>👋</span>
              </h1>
              <p className="mt-1 font-outfit text-[18px] text-dash-text-faint">
                {isApproved && summary
                  ? summary.active_risers_this_month === 0
                    ? 'Start helping Risers grow!'
                    : `You are helping ${summary.active_risers_this_month} riser${summary.active_risers_this_month === 1 ? '' : 's'} grow this month`
                  : 'Welcome back'}
              </p>
            </div>

            {/* Application status — the live signal of where a Lifter's verification stands.
                Once approved this has served its purpose and would just be stale clutter on
                every future visit, so it only renders while verification is still in flight. */}
            {!isApproved && (
              <section className="mb-6 rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-outfit text-lg font-semibold text-auth-text">
                    {STATUS_COPY[data.verification.status].heading}
                  </h2>
                  <span className={`shrink-0 rounded border px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${STATUS_BADGE_STYLE[data.verification.status]}`}>
                    {STATUS_COPY[data.verification.status].badge}
                  </span>
                </div>
                <p className="mt-2 font-urbanist text-sm leading-relaxed text-dash-text-body">
                  {STATUS_COPY[data.verification.status].body}
                </p>

                {data.verification.feedback && (
                  <div className="mt-4 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3.5">
                    <p className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
                      Feedback from our team
                    </p>
                    <p className="mt-1.5 font-urbanist text-sm leading-relaxed text-dash-text-body">
                      {data.verification.feedback}
                    </p>
                  </div>
                )}

                {data.verification.status === 'changes_requested' && (
                  <Link
                    href="/onboarding/lifter/step-1"
                    className="brand-gradient-bg mt-4 inline-flex items-center gap-2 rounded-[10px] px-5 py-2.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    Update your application
                  </Link>
                )}
              </section>
            )}

            {/* The sections below all depend on an approved, Connect-visible profile —
                sessions, earnings, and ratings are structurally zero before that, and
                encouraging Riser outreach (Recommended Risers) pre-approval is premature. */}
            {isApproved && (
              <>
                {!summaryLoading && summary && (
                  <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <StatCard icon={<PlayIcon />} label="Session this month" value={String(summary.sessions_this_month)} />
                    <StatCard icon={<PeopleIcon />} label="Active Risers" value={String(summary.active_risers_this_month)} />
                    <StatCard
                      icon={<WalletIcon />}
                      label="Earning this month"
                      value={earnings ? formatInr(earnings.summary.current_month_earned_paise) : '—'}
                    />
                    <StatCard
                      icon={<StarIcon />}
                      label="Average ratings"
                      value={summary.impact.avg_rating !== null ? summary.impact.avg_rating.toFixed(1) : '—'}
                    />
                  </div>
                )}

                {!summaryLoading && summary && (
                  <div className="mb-6 grid grid-cols-1 gap-3 lg:grid-cols-2">
                    <UpcomingSessionsPanel sessions={summary.upcoming_sessions} />
                    {skillsInDemand && <SkillsInDemandPanel skills={skillsInDemand} />}
                  </div>
                )}

                {earnings && earnings.monthly_snapshot.length > 0 && (
                  <section className="mb-6 rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
                    <div className="flex items-center justify-between">
                      <h2 className="font-outfit text-2xl font-semibold text-auth-text">Earning Snapshot</h2>
                      <EarningsRangeDropdown value={snapshotMonths} onChange={setSnapshotMonths} />
                    </div>
                    <div className="mt-4">
                      <EarningsAreaChart
                        data={earnings.monthly_snapshot.map((m) => ({
                          month: m.month,
                          totalEarnedInr: Math.round(m.total_earned_paise / 100),
                        }))}
                      />
                    </div>
                  </section>
                )}

                {recommendedRisers && recommendedRisers.length > 0 && (
                  <section className="mb-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="font-outfit text-2xl font-semibold text-auth-text">Recommended Risers</h2>
                        <p className="mt-2 font-outfit text-[16px] text-dash-text-quiet">
                          Connect with risers whose goals match your expertise
                        </p>
                      </div>
                      <Link href="/dashboardlifter/risers" className="font-outfit text-[20px] font-medium text-dash-link-teal">
                        View All →
                      </Link>
                    </div>
                    <div className="mt-4 flex gap-4 overflow-x-auto pb-2">
                      {recommendedRisers.map((riser) => (
                        <RecommendedRiserCard
                          key={riser.riser_id}
                          riser={riser}
                          className="w-[280px] shrink-0 sm:w-[300px] lg:w-[321px]"
                          viewProfileHref={`/dashboardlifter/risers`}
                          onConnect={() => void handleConnect(riser.riser_id)}
                          connectionState={
                            connectedRiserIds.has(riser.riser_id)
                              ? 'connected'
                              : connectingRiserId === riser.riser_id
                                ? 'connecting'
                                : 'idle'
                          }
                        />
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
