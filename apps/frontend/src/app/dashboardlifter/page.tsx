'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import {
  fetchLifterMe,
  type LifterMe,
  type OfferingApprovalStatus,
  type VerificationState,
} from '@/lib/lifter-me';
import { acceptSession, declineSession, fetchSessions, type SessionDetail } from '@/lib/sessions';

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

export default function DashboardLifterPage() {
  const [data, setData] = useState<LifterMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [pendingSessions, setPendingSessions] = useState<SessionDetail[]>([]);
  const [pendingLoading, setPendingLoading] = useState(true);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});

  const loadPending = useCallback(async (signal?: AbortSignal) => {
    setPendingLoading(true);
    try {
      const { sessions } = await fetchSessions({ role: 'lifter', status: ['PENDING'], limit: 20 }, signal);
      if (signal?.aborted) return;
      setPendingSessions(sessions);
    } catch {
      // Non-fatal — the rest of the dashboard still renders without the pending list.
    } finally {
      if (!signal?.aborted) setPendingLoading(false);
    }
  }, []);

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
        setError(err instanceof Error ? err.message : 'Could not load your dashboard.');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    void loadPending(ac.signal);
    return () => ac.abort();
  }, [loadPending]);

  async function handleAccept(id: string) {
    setActioningId(id);
    setActionErrors((prev) => ({ ...prev, [id]: '' }));
    try {
      await acceptSession(id);
      setPendingSessions((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'accept_failed';
      setActionErrors((prev) => ({
        ...prev,
        [id]:
          message === 'fund_account_required'
            ? 'Add a bank account or UPI ID in your profile settings before accepting sessions.'
            : message === 'payment_required'
              ? "This Riser's payment hasn't been confirmed yet — try again shortly."
              : 'Could not accept this request. Try again.',
      }));
    } finally {
      setActioningId(null);
    }
  }

  async function handleDecline(id: string) {
    setActioningId(id);
    setActionErrors((prev) => ({ ...prev, [id]: '' }));
    try {
      await declineSession(id);
      setPendingSessions((prev) => prev.filter((s) => s.id !== id));
    } catch {
      setActionErrors((prev) => ({ ...prev, [id]: 'Could not decline this request. Try again.' }));
    } finally {
      setActioningId(null);
    }
  }

  return (
    <>
      <LifterTopBar />
      <main className="mx-auto max-w-[1000px] px-4 py-8 sm:px-6 lg:px-8">
        {loading ? (
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        ) : error || !data ? (
          <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
            <p className="font-outfit text-sm text-dash-text-quiet">{error ?? 'Could not load your dashboard.'}</p>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">
                Welcome back, {data.name.split(' ')[0]}
              </h1>
              {(data.current_role || data.current_company) && (
                <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[16px]">
                  {[data.current_role, data.current_company].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>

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

            {/* Pending session requests */}
            {!pendingLoading && pendingSessions.length > 0 && (
              <section className="mb-6">
                <h2 className="mb-3 font-outfit text-lg font-semibold text-auth-text">
                  Pending Requests
                  <span className="ml-2 font-urbanist text-sm font-normal text-dash-text-quiet">
                    {pendingSessions.length} awaiting your response
                  </span>
                </h2>
                <div className="flex flex-col gap-3">
                  {pendingSessions.map((s) => {
                    const isUnpaid = s.payment_status === 'created';
                    return (
                      <div
                        key={s.id}
                        className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-5 py-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-outfit text-[16px] font-semibold text-auth-text">{s.other_party.name}</p>
                            <p className="mt-0.5 font-outfit text-xs text-dash-text-quiet">{s.topic}</p>
                            <p className="mt-1 font-urbanist text-sm text-dash-text-faint">
                              Requested for{' '}
                              {s.scheduled_at
                                ? `${new Date(s.scheduled_at).toLocaleDateString('en-GB', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                  })}, ${new Date(s.scheduled_at)
                                    .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
                                    .toUpperCase()}`
                                : '—'}
                            </p>
                            {s.topic_notes && (
                              <p className="mt-1.5 font-urbanist text-sm text-dash-text-body">{s.topic_notes}</p>
                            )}
                            {isUnpaid && (
                              <p className="mt-1.5 font-urbanist text-xs text-dash-badge-gold">
                                Payment processing — you&apos;ll be able to accept once it&apos;s confirmed.
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleAccept(s.id)}
                              disabled={actioningId === s.id || isUnpaid}
                              title={isUnpaid ? 'Waiting for payment to be confirmed' : undefined}
                              className="brand-gradient-bg rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDecline(s.id)}
                              disabled={actioningId === s.id}
                              className="rounded-[10px] border-[0.5px] border-dash-badge-red px-4 py-2 font-outfit text-sm font-semibold text-dash-badge-red transition-colors hover:bg-dash-badge-red/10 disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                        {actionErrors[s.id] && (
                          <p className="mt-2 font-urbanist text-xs text-dash-badge-red">{actionErrors[s.id]}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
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
