'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { useUser } from '@/lib/clerk-react';
import { getPostAuthRedirectForUser } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import {
  fetchLifterMe,
  fetchLifterDashboard,
  type LifterMe,
  type LifterDashboardSummary,
  type OfferingApprovalStatus,
  type VerificationState,
} from '@/lib/lifter-me';

function formatRequestedFor(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = new Date(iso)
    .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toUpperCase();
  return `${date}, ${time}`;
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

const OFFERING_STATUS_STYLE: Record<OfferingApprovalStatus, string> = {
  pending: 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
  approved: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
  rejected: 'bg-dash-badge-red/15 text-dash-badge-red border-dash-badge-red/30',
};

function formatEnumLabel(value: string): string {
  return value.replace(/_/g, ' ');
}

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

const STAT_CARD_CLASS = 'rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-5 py-4';
const WIDGET_CLASS = 'rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-5 py-4';

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className={STAT_CARD_CLASS}>
      <p className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">{label}</p>
      <p className="brand-gradient-text mt-1.5 font-outfit text-2xl font-semibold">{value}</p>
    </div>
  );
}

function ImpactStatCards({ impact }: { impact: LifterDashboardSummary['impact'] }) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard label="Lives Impacted" value={String(impact.lives_impacted)} />
      <StatCard label="Value Created" value={formatInr(impact.value_created_paise)} />
      <StatCard label="Return Rate" value={`${impact.return_rate_pct}%`} />
      <StatCard label="Avg Rating" value={impact.avg_rating !== null ? impact.avg_rating.toFixed(1) : '—'} />
    </div>
  );
}

function PendingRequestsWidget({ count }: { count: number }) {
  return (
    <Link href="/dashboardlifter/session-requests" className={`${WIDGET_CLASS} block transition-colors hover:bg-white/5`}>
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-outfit text-lg font-semibold text-auth-text">Session Requests</h2>
          <p className="mt-1 font-urbanist text-sm text-dash-text-faint">
            {count > 0 ? `${count} awaiting your response` : 'No pending requests right now'}
          </p>
        </div>
        <span className="font-outfit text-sm font-semibold text-dash-link-teal">View all →</span>
      </div>
    </Link>
  );
}

function UpcomingSessionsWidget({ sessions }: { sessions: LifterDashboardSummary['upcoming_sessions'] }) {
  return (
    <Link href="/dashboardlifter/sessions-upcoming" className={`${WIDGET_CLASS} block transition-colors hover:bg-white/5`}>
      <div className="flex items-center justify-between">
        <h2 className="font-outfit text-lg font-semibold text-auth-text">Upcoming Sessions</h2>
        <span className="font-outfit text-sm font-semibold text-dash-link-teal">View all →</span>
      </div>
      {sessions.length === 0 ? (
        <p className="mt-2 font-urbanist text-sm text-dash-text-quiet">Nothing scheduled yet.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5">
          {sessions.map((s) => (
            <li key={s.session_id} className="font-urbanist text-sm text-dash-text-body">
              {s.riser_name} · {s.topic} — {formatRequestedFor(s.scheduled_at)}
            </li>
          ))}
        </ul>
      )}
    </Link>
  );
}

function RecentHistoryWidget({ sessions }: { sessions: LifterDashboardSummary['recent_completed_sessions'] }) {
  return (
    // My Risers (P4-WEB-04.1) doesn't exist yet on this branch — links to the
    // completed-sessions history page instead, which satisfies the same
    // "see recent history" intent with a page that actually exists today.
    <Link href="/dashboardlifter/session-completed" className={`${WIDGET_CLASS} block transition-colors hover:bg-white/5`}>
      <div className="flex items-center justify-between">
        <h2 className="font-outfit text-lg font-semibold text-auth-text">Recent History</h2>
        <span className="font-outfit text-sm font-semibold text-dash-link-teal">View all →</span>
      </div>
      {sessions.length === 0 ? (
        <p className="mt-2 font-urbanist text-sm text-dash-text-quiet">No completed sessions yet.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5">
          {sessions.map((s) => (
            <li key={s.session_id} className="font-urbanist text-sm text-dash-text-body">
              {s.riser_name} · {s.topic} — {formatRequestedFor(s.scheduled_at)}
            </li>
          ))}
        </ul>
      )}
    </Link>
  );
}

export default function DashboardLifterPage() {
  const { user } = useUser();
  const [data, setData] = useState<LifterMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [summary, setSummary] = useState<LifterDashboardSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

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
        // Non-fatal — stat cards/widgets just stay hidden below.
      } finally {
        if (!ac.signal.aborted) setSummaryLoading(false);
      }
    })();
    return () => ac.abort();
  }, []);

  // A non-Lifter should never actually see this page — this only happens when a
  // role-blind redirect sends them here by mistake. Bounce them to their real home
  // instead of leaving them on a dead-end with a raw backend error code.
  useRedirectAwayIfWrongRole(error === 'lifter_only', getPostAuthRedirectForUser(user));

  return (
    <>
      <LifterTopBar />
      <main className="mx-auto max-w-[1000px] px-4 py-8 sm:px-6 lg:px-8">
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
              <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Lifter Dashboard</h1>
              <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[16px]">
                Welcome back, {data.name.split(' ')[0]}
                {(data.current_role || data.current_company) &&
                  ` · ${[data.current_role, data.current_company].filter(Boolean).join(', ')}`}
              </p>
            </div>

            {!summaryLoading && summary && <ImpactStatCards impact={summary.impact} />}

            {/* Application status */}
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

            {!summaryLoading && summary && (
              <div className="mb-6 grid grid-cols-1 gap-3 lg:grid-cols-3">
                <PendingRequestsWidget count={summary.pending_request_count} />
                <UpcomingSessionsWidget sessions={summary.upcoming_sessions} />
                <RecentHistoryWidget sessions={summary.recent_completed_sessions} />
              </div>
            )}

            {/* Session offerings */}
            {data.service_offerings.length > 0 && (
              <section>
                <h2 className="mb-3 font-outfit text-lg font-semibold text-auth-text">Your Session Offerings</h2>
                <div className="flex flex-col gap-3">
                  {data.service_offerings.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-5 py-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-outfit text-[16px] font-semibold text-auth-text">{o.title}</p>
                        <span className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${OFFERING_STATUS_STYLE[o.approval_status]}`}>
                          {o.approval_status}
                        </span>
                      </div>
                      <p className="mt-1 font-outfit text-xs text-dash-text-quiet">
                        ₹{o.price_inr} · {o.duration_minutes} min · {formatEnumLabel(o.category)} · {formatEnumLabel(o.delivery_format)}
                      </p>
                      {o.approval_status === 'pending' && (
                        <p className="mt-2 font-urbanist text-xs text-dash-text-faint">
                          Awaiting admin review — Risers won&apos;t see this offering until it&apos;s approved.
                        </p>
                      )}
                      {o.approval_status === 'rejected' && o.rejection_reason && (
                        <p className="mt-2 font-urbanist text-xs text-dash-badge-red">Reason: {o.rejection_reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}
