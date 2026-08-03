'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { useUser } from '@/lib/clerk-react';
import { getPostAuthRedirectForUser } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import {
  fetchLifterMe,
  type LifterMe,
  type OfferingApprovalStatus,
  type VerificationState,
} from '@/lib/lifter-me';
import { acceptSession, declineSession, fetchSessions, type SessionDetail } from '@/lib/sessions';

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

export default function DashboardLifterPage() {
  const { user } = useUser();
  const [data, setData] = useState<LifterMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [pendingSessions, setPendingSessions] = useState<SessionDetail[]>([]);
  const [pendingLoading, setPendingLoading] = useState(true);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [actionErrors, setActionErrors] = useState<Record<string, { text: string; showPaymentsLink: boolean }>>({});
  const [confirmTarget, setConfirmTarget] = useState<{ session: SessionDetail; action: 'accept' | 'decline' } | null>(null);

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
        // Never surface the raw backend error code — 'lifter_only' in particular means a
        // non-Lifter (e.g. a Riser) landed on this page by mistake; redirect them to their
        // real home below instead of showing anything at all.
        setError(err instanceof Error ? err.message : 'unknown_error');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    void loadPending(ac.signal);
    return () => ac.abort();
  }, [loadPending]);

  // A non-Lifter should never actually see this page — this only happens when a
  // role-blind redirect sends them here by mistake. Bounce them to their real home
  // instead of leaving them on a dead-end with a raw backend error code.
  useRedirectAwayIfWrongRole(error === 'lifter_only', getPostAuthRedirectForUser(user));

  async function handleAccept(id: string): Promise<boolean> {
    setActioningId(id);
    setActionErrors((prev) => ({ ...prev, [id]: { text: '', showPaymentsLink: false } }));
    try {
      await acceptSession(id);
      setPendingSessions((prev) => prev.filter((s) => s.id !== id));
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'accept_failed';
      setActionErrors((prev) => ({
        ...prev,
        [id]:
          message === 'fund_account_required'
            ? { text: 'Add a bank account or UPI ID before accepting sessions.', showPaymentsLink: true }
            : message === 'payment_required'
              ? { text: "This Riser's payment hasn't been confirmed yet — try again shortly.", showPaymentsLink: false }
              : { text: 'Could not accept this request. Try again.', showPaymentsLink: false },
      }));
      return false;
    } finally {
      setActioningId(null);
    }
  }

  async function handleDecline(id: string): Promise<boolean> {
    setActioningId(id);
    setActionErrors((prev) => ({ ...prev, [id]: { text: '', showPaymentsLink: false } }));
    try {
      await declineSession(id);
      setPendingSessions((prev) => prev.filter((s) => s.id !== id));
      return true;
    } catch {
      setActionErrors((prev) => ({
        ...prev,
        [id]: { text: 'Could not decline this request. Try again.', showPaymentsLink: false },
      }));
      return false;
    } finally {
      setActioningId(null);
    }
  }

  async function confirmPendingAction() {
    if (!confirmTarget) return;
    const { session, action } = confirmTarget;
    const succeeded = action === 'accept' ? await handleAccept(session.id) : await handleDecline(session.id);
    if (succeeded) setConfirmTarget(null);
  }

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
                              Requested for {formatRequestedFor(s.scheduled_at)}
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
                              onClick={() => setConfirmTarget({ session: s, action: 'accept' })}
                              disabled={actioningId === s.id || isUnpaid}
                              title={isUnpaid ? 'Waiting for payment to be confirmed' : undefined}
                              className="brand-gradient-bg rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmTarget({ session: s, action: 'decline' })}
                              disabled={actioningId === s.id}
                              className="rounded-[10px] border-[0.5px] border-dash-badge-red px-4 py-2 font-outfit text-sm font-semibold text-dash-badge-red transition-colors hover:bg-dash-badge-red/10 disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                        {actionErrors[s.id]?.text && (
                          <p className="mt-2 font-urbanist text-xs text-dash-badge-red">
                            {actionErrors[s.id].text}
                            {actionErrors[s.id].showPaymentsLink && (
                              <>
                                {' '}
                                <Link href="/dashboardlifter/payments" className="underline hover:text-dash-badge-red/80">
                                  Set it up →
                                </Link>
                              </>
                            )}
                          </p>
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

      <Transition show={!!confirmTarget} as="div">
        <Dialog onClose={() => actioningId === null && setConfirmTarget(null)} className="relative z-50">
          <TransitionChild
            enter="transition ease-out duration-200"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="transition ease-in duration-150"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" aria-hidden="true" />
          </TransitionChild>

          <div className="fixed inset-0 flex items-center justify-center p-4">
            <TransitionChild
              enter="transition ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="transition ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <DialogPanel className="w-full max-w-md rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
                {confirmTarget && (
                  <>
                    <DialogTitle className="font-outfit text-xl font-semibold text-auth-text">
                      {confirmTarget.action === 'accept' ? 'Accept this session request?' : 'Decline this session request?'}
                    </DialogTitle>

                    <dl className="mt-4 flex flex-col gap-2.5 rounded-[16px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-4 py-3.5">
                      <div>
                        <dt className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">Riser</dt>
                        <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">{confirmTarget.session.other_party.name}</dd>
                      </div>
                      <div>
                        <dt className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">Offering</dt>
                        <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">{confirmTarget.session.topic}</dd>
                      </div>
                      <div>
                        <dt className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">When</dt>
                        <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">
                          {formatRequestedFor(confirmTarget.session.scheduled_at)}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
                          What the Riser hopes to get out of this
                        </dt>
                        <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">
                          {confirmTarget.session.topic_notes || 'No expectations shared.'}
                        </dd>
                      </div>
                    </dl>

                    <p className="mt-3 font-urbanist text-sm leading-relaxed text-dash-text-body">
                      {confirmTarget.action === 'accept'
                        ? "You're agreeing to host this session."
                        : "This will cancel the request and the Riser will be shown other Lifters as alternatives. This can't be undone."}
                    </p>
                    {actionErrors[confirmTarget.session.id]?.text && (
                      <p className="mt-3 font-urbanist text-xs text-dash-badge-red">
                        {actionErrors[confirmTarget.session.id].text}
                        {actionErrors[confirmTarget.session.id].showPaymentsLink && (
                          <>
                            {' '}
                            <Link href="/dashboardlifter/payments" className="underline hover:text-dash-badge-red/80">
                              Set it up →
                            </Link>
                          </>
                        )}
                      </p>
                    )}
                    <div className="mt-6 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmTarget(null)}
                        disabled={actioningId !== null}
                        className="rounded-[10px] border-[0.5px] border-dash-card-border px-4 py-2 font-outfit text-sm font-semibold text-dash-text-quiet transition-colors hover:bg-white/5 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void confirmPendingAction()}
                        disabled={actioningId !== null}
                        className={
                          confirmTarget.action === 'accept'
                            ? 'brand-gradient-bg rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50'
                            : 'rounded-[10px] bg-dash-badge-red px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50'
                        }
                      >
                        {actioningId === confirmTarget.session.id
                          ? confirmTarget.action === 'accept'
                            ? 'Accepting…'
                            : 'Declining…'
                          : confirmTarget.action === 'accept'
                            ? 'Accept'
                            : 'Decline'}
                      </button>
                    </div>
                  </>
                )}
              </DialogPanel>
            </TransitionChild>
          </div>
        </Dialog>
      </Transition>
    </>
  );
}
