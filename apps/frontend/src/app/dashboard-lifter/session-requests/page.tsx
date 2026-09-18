'use client';

import { useCallback, useEffect, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { RescheduleSlotPicker } from '@/components/ui/RescheduleSlotPicker';
import { useUser } from '@/lib/clerk-react';
import { getPostAuthRedirectForUser } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import { fetchLifterMe } from '@/lib/lifter-me';
import {
  acceptSession,
  declineSession,
  rescheduleSession,
  fetchLifterSessionRequests,
  formatTimeRemaining,
  type LifterSessionRequest,
} from '@/lib/sessions';

function formatRequestedFor(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = new Date(iso)
    .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toUpperCase();
  return `${date}, ${time}`;
}

function formatDeadline(iso: string | null, now: number): { label: string; urgent: boolean; expired: boolean } {
  const remaining = formatTimeRemaining(iso, now);
  if (remaining.expired || !iso) return remaining;
  return { ...remaining, label: `${remaining.label} left to respond` };
}

type ActionKind = 'accept' | 'decline';
type ActionError = { text: string };

export default function SessionRequestsPage() {
  const { user } = useUser();
  const [requests, setRequests] = useState<LifterSessionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [actionErrors, setActionErrors] = useState<Record<string, ActionError>>({});
  const [confirmTarget, setConfirmTarget] = useState<{ request: LifterSessionRequest; action: ActionKind } | null>(null);
  const [altTimeOpenId, setAltTimeOpenId] = useState<string | null>(null);
  const [altTimeStart, setAltTimeStart] = useState<Date | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // The picker needs the caller's own DB user id (== lifter_id on these
  // sessions) to fetch their real availability — Clerk's `user.id` is a
  // different id space, so this is fetched once rather than derived from it.
  const [lifterId, setLifterId] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const { requests: fetched } = await fetchLifterSessionRequests(signal);
      if (signal?.aborted) return;
      setRequests(fetched);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'unknown_error');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    void load(ac.signal);
    return () => ac.abort();
  }, [load]);

  useEffect(() => {
    const ac = new AbortController();
    fetchLifterMe(ac.signal)
      .then((me) => {
        if (!ac.signal.aborted) setLifterId(me.user_id);
      })
      .catch(() => {
        /* Suggest Alternative just stays disabled without a lifterId — the
         * rest of the page (accept/decline) doesn't depend on it. */
      });
    return () => ac.abort();
  }, []);

  // Keeps the per-card deadline countdown fresh without a per-second re-render.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  // A non-Lifter should never actually see this page — bounce them to their real home.
  useRedirectAwayIfWrongRole(error === 'lifter_only', getPostAuthRedirectForUser(user));

  async function handleAccept(id: string): Promise<boolean> {
    setActioningId(id);
    setActionErrors((prev) => ({ ...prev, [id]: { text: '' } }));
    try {
      await acceptSession(id);
      setRequests((prev) => prev.filter((r) => r.session_id !== id));
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'accept_failed';
      setActionErrors((prev) => ({
        ...prev,
        [id]:
          message === 'payment_required'
            ? { text: "This Riser's payment hasn't been confirmed yet — try again shortly." }
            : message === 'slot_unavailable'
              ? { text: 'This slot was just taken by another accepted request — decline this one or suggest an alternative time.' }
              : { text: 'Could not accept this request. Try again.' },
      }));
      return false;
    } finally {
      setActioningId(null);
    }
  }

  async function handleDecline(id: string): Promise<boolean> {
    setActioningId(id);
    setActionErrors((prev) => ({ ...prev, [id]: { text: '' } }));
    try {
      await declineSession(id);
      setRequests((prev) => prev.filter((r) => r.session_id !== id));
      return true;
    } catch {
      setActionErrors((prev) => ({
        ...prev,
        [id]: { text: 'Could not decline this request. Try again.' },
      }));
      return false;
    } finally {
      setActioningId(null);
    }
  }

  async function confirmAction() {
    if (!confirmTarget) return;
    const { request, action } = confirmTarget;
    const succeeded = action === 'accept' ? await handleAccept(request.session_id) : await handleDecline(request.session_id);
    if (succeeded) setConfirmTarget(null);
  }

  async function handleSuggestAlternative(id: string) {
    if (!altTimeStart) return;
    setActioningId(id);
    setActionErrors((prev) => ({ ...prev, [id]: { text: '' } }));
    try {
      await rescheduleSession(id, altTimeStart.toISOString());
      // Moves to PENDING_RESCHEDULE_CONFIRMATION — no longer belongs in this Lifter's
      // pending-requests view until/unless the Riser rejects it.
      setRequests((prev) => prev.filter((r) => r.session_id !== id));
      setAltTimeOpenId(null);
      setAltTimeStart(null);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setActionErrors((prev) => ({
        ...prev,
        [id]: {
          text:
            code === 'slot_unavailable'
              ? 'That time was just taken — pick another slot.'
              : 'Could not send that time. Try again.',
        },
      }));
    } finally {
      setActioningId(null);
    }
  }

  return (
    <>
      <LifterTopBar />
      <main className="mx-auto max-w-[1000px] px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="mb-1 font-outfit text-2xl font-semibold text-white lg:text-[30px]">Session Requests</h1>
        <p className="mb-6 font-urbanist text-sm text-dash-text-faint">
          Respond before a request&apos;s deadline — after that it auto-expires and the Riser is shown other Lifters.
        </p>

        {loading ? (
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        ) : error && error !== 'lifter_only' ? (
          <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
            <p className="font-outfit text-sm text-dash-text-quiet">Could not load your session requests. Please try again.</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
            <p className="font-outfit text-sm text-dash-text-quiet">No pending requests right now.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {requests.map((r) => {
              const deadline = formatDeadline(r.response_deadline, now);
              const isActioning = actioningId === r.session_id;
              const paymentPending = r.payment_status === 'created';
              return (
                <div
                  key={r.session_id}
                  className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-5 py-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      {r.riser.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={r.riser.avatar_url}
                          alt=""
                          className="h-11 w-11 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-dash-icon-bg font-outfit text-sm font-semibold text-white">
                          {r.riser.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="font-outfit text-[16px] font-semibold text-auth-text">{r.riser.name}</p>
                        {r.riser.title && (
                          <p className="font-outfit text-xs text-dash-text-quiet">{r.riser.title}</p>
                        )}
                        <p className="mt-0.5 font-outfit text-xs text-dash-text-quiet">{r.topic}</p>
                        <p className="mt-1 font-urbanist text-sm text-dash-text-faint">
                          Requested for {formatRequestedFor(r.requested_time)}
                        </p>
                        {r.topic_notes && (
                          <p className="mt-1.5 font-urbanist text-sm text-dash-text-body">{r.topic_notes}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span
                        className={`rounded px-2.5 py-1 font-outfit text-xs font-semibold ${
                          deadline.expired
                            ? 'bg-dash-badge-red/15 text-dash-badge-red'
                            : deadline.urgent
                              ? 'bg-dash-badge-gold/15 text-dash-badge-gold'
                              : 'bg-dash-success-green/15 text-dash-success-green'
                        }`}
                      >
                        {deadline.label}
                      </span>
                      {/* D-followup: the Riser's payment hasn't cleared yet — Accept
                          will 402 until this becomes 'paid'. Decline/Suggest
                          Alternative don't need payment to have succeeded, so
                          only Accept is disabled below, not the whole card. */}
                      {paymentPending && (
                        <span className="rounded bg-dash-badge-gold/15 px-2.5 py-1 font-outfit text-xs font-semibold text-dash-badge-gold">
                          Payment pending
                        </span>
                      )}
                    </div>
                  </div>

                  {r.match && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[12px] bg-dash-match-badge-bg px-3 py-2">
                      <span className="shrink-0 font-outfit text-xs font-bold text-dash-skill-cyan">
                        {r.match.score}% Match
                      </span>
                      <span className="font-urbanist text-xs text-dash-text-body">{r.match.explanation}</span>
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmTarget({ request: r, action: 'accept' })}
                      disabled={isActioning || paymentPending}
                      title={paymentPending ? "Waiting on the Riser's payment to clear" : undefined}
                      className="brand-gradient-bg rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAltTimeOpenId(altTimeOpenId === r.session_id ? null : r.session_id);
                        setAltTimeStart(null);
                      }}
                      disabled={isActioning || !lifterId}
                      title={!lifterId ? 'Loading your availability…' : undefined}
                      className="rounded-[10px] border-[0.5px] border-dash-card-border px-4 py-2 font-outfit text-sm font-semibold text-dash-text-body transition-colors hover:bg-white/5 disabled:opacity-50"
                    >
                      Suggest Alternative
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTarget({ request: r, action: 'decline' })}
                      disabled={isActioning}
                      className="rounded-[10px] border-[0.5px] border-dash-badge-red px-4 py-2 font-outfit text-sm font-semibold text-dash-badge-red transition-colors hover:bg-dash-badge-red/10 disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>

                  {altTimeOpenId === r.session_id && lifterId && (
                    <div className="mt-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-4">
                      <p className="mb-3 font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
                        Propose a new time — your real open slots
                      </p>
                      <RescheduleSlotPicker
                        lifterId={lifterId}
                        durationMinutes={r.duration_minutes ?? 60}
                        excludeSessionId={r.session_id}
                        selectedStart={altTimeStart}
                        onSelectStart={setAltTimeStart}
                      />
                      <button
                        type="button"
                        onClick={() => void handleSuggestAlternative(r.session_id)}
                        disabled={!altTimeStart || isActioning}
                        className="brand-gradient-bg mt-3 rounded-[10px] px-4 py-1.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {isActioning ? 'Sending…' : 'Send'}
                      </button>
                    </div>
                  )}

                  {actionErrors[r.session_id]?.text && (
                    <p className="mt-2 font-urbanist text-xs text-dash-badge-red">
                      {actionErrors[r.session_id]!.text}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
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
                        <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">{confirmTarget.request.riser.name}</dd>
                      </div>
                      <div>
                        <dt className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">Offering</dt>
                        <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">{confirmTarget.request.topic}</dd>
                      </div>
                      <div>
                        <dt className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">When</dt>
                        <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">
                          {formatRequestedFor(confirmTarget.request.requested_time)}
                        </dd>
                      </div>
                    </dl>

                    <p className="mt-3 font-urbanist text-sm leading-relaxed text-dash-text-body">
                      {confirmTarget.action === 'accept'
                        ? "You're agreeing to host this session."
                        : "This will cancel the request, refund the Riser, and show them other Lifters as alternatives. This can't be undone."}
                    </p>
                    {actionErrors[confirmTarget.request.session_id]?.text && (
                      <p className="mt-3 font-urbanist text-xs text-dash-badge-red">
                        {actionErrors[confirmTarget.request.session_id]!.text}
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
                        onClick={() => void confirmAction()}
                        disabled={actioningId !== null}
                        className={
                          confirmTarget.action === 'accept'
                            ? 'brand-gradient-bg rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50'
                            : 'rounded-[10px] bg-dash-badge-red px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50'
                        }
                      >
                        {actioningId === confirmTarget.request.session_id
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
