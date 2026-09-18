'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ConnectRequestError, sendConnectRequest } from '@/lib/peer-connect';
import { formatSessionDate, PAYMENT_STATUS_META } from './MySessionsPage';
import type { SessionDetail } from '@/lib/sessions';
import { initialsFromName } from '@/lib/connect';

type ConnectState = 'idle' | 'connecting' | 'pending' | 'accepted' | 'declined';

const CONNECT_LABEL: Record<ConnectState, string> = {
  idle: '+ Connect',
  connecting: 'Connecting…',
  pending: 'Requested',
  accepted: 'Connected',
  declined: 'Not Available',
};

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden>
      <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

// A session only has real money in play once it's PENDING/ACCEPTED/SCHEDULED/
// IN_PROGRESS/etc — the reminder/escrow copy and Cancel/Start actions below
// only make sense while the session hasn't happened yet.
const UPCOMING_LIKE_STATUSES = new Set([
  'PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RESCHEDULE_CONFIRMATION',
]);

function PayoutDetails({ session }: { session: SessionDetail }) {
  if (session.amount_paise == null || session.platform_fee_paise == null || session.lifter_payout_paise == null) {
    return null;
  }
  const rows = [
    { label: 'Gross', value: session.amount_paise },
    { label: 'Commission', value: session.platform_fee_paise },
    { label: 'Net', value: session.lifter_payout_paise },
  ];
  return (
    <div className="rounded-2xl bg-dash-calendar-bg p-5">
      <p className="font-outfit text-sm font-medium text-auth-text">Payout Details</p>
      <div className="mt-3 flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between font-outfit text-sm text-dash-text-quiet">
            <span>{row.label}</span>
            <span>{formatInr(row.value)}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 h-px w-full bg-dash-card-divider" aria-hidden />
      <div className="mt-3 flex items-center justify-between">
        <p className="font-outfit text-sm font-bold text-auth-text">Total</p>
        <p className="brand-gradient-text font-outfit text-lg">{formatInr(session.lifter_payout_paise)}</p>
      </div>
    </div>
  );
}

/** Lifter-facing "Booking Detail" for one of their own sessions (Upcoming or
 * Completed) — mirrors what the Riser sees on /booking-confirmed (escrow/
 * reminder info, Join/Start action) but framed for the Lifter's side: a Riser
 * card with a real "+Connect" (the same peer-connect feature already live on
 * /dashboard-lifter and /connect-lifter), "Start Session" instead of "Join
 * Session", and — once COMPLETED — a real Gross/Commission/Net payout
 * breakdown (session_payments' own stored figures, no fabricated TDS line;
 * there's no TDS deduction in the real payout model today). Rendered as a
 * modal (not a page nav) so the Lifter never leaves their own dashboard chrome
 * — the bug this replaces was exactly that: View Details dropping the Lifter
 * onto the Riser-only /booking-confirmed (or generic /sessions/detail) page. */
export function LifterBookingDetailModal({
  session,
  open,
  onClose,
  onCancelClick,
}: {
  session: SessionDetail | null;
  open: boolean;
  onClose: () => void;
  onCancelClick?: (session: SessionDetail) => void;
}) {
  const [connectState, setConnectState] = useState<ConnectState>('idle');

  if (!open || !session) return null;

  const other = session.other_party;
  const bookingRef = `#${session.id.slice(0, 8).toUpperCase()}`;
  const canJoin = session.status === 'SCHEDULED' || session.status === 'IN_PROGRESS';
  const paymentHeldInEscrow = session.payment_status === 'paid' || session.payment_status === 'in_escrow';
  const isUpcomingLike = UPCOMING_LIKE_STATUSES.has(session.status);

  async function handleConnect() {
    if (connectState !== 'idle') return;
    setConnectState('connecting');
    try {
      await sendConnectRequest(other.user_id);
      setConnectState('pending');
    } catch (err) {
      if (err instanceof ConnectRequestError) {
        if (err.message === 'already_connected') {
          setConnectState(err.connectionStatus ?? 'pending');
        } else if (err.message === 'previously_declined') {
          setConnectState('declined');
        } else {
          setConnectState('idle');
        }
      } else {
        setConnectState('idle');
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lifter-booking-detail-title"
      onClick={onClose}
    >
      <div
        className="relative flex w-full max-w-[860px] flex-col gap-6 rounded-[28px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="lifter-booking-detail-title" className="font-outfit text-[22px] font-semibold text-auth-text">
            Booking Detail
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-full text-dash-text-role transition-colors hover:bg-white/5 hover:text-auth-text"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-5 rounded-2xl bg-dash-calendar-bg p-5">
            <div>
              <p className="brand-gradient-text font-outfit text-xs font-semibold">Booking ID: {bookingRef}</p>
              <div className="mt-1 flex items-start justify-between gap-3">
                <h3 className="font-outfit text-lg font-medium text-auth-text">{session.topic}</h3>
                {session.price_inr != null && (
                  <p className="shrink-0 font-outfit text-lg text-white">₹{session.price_inr.toLocaleString('en-IN')}</p>
                )}
              </div>
            </div>

            <div>
              <p className="font-outfit text-sm font-medium text-auth-text">Date &amp; Time</p>
              <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
                {formatSessionDate(session.scheduled_at)}
                {session.duration_minutes ? ` · ${session.duration_minutes} min` : ''}
              </p>
            </div>

            {session.topic_notes && (
              <div>
                <p className="font-outfit text-sm font-medium text-auth-text">Additional Comments</p>
                <p className="mt-1 font-outfit text-sm text-dash-text-description">{session.topic_notes}</p>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-5">
            <div className="rounded-2xl bg-dash-calendar-bg p-5">
              <p className="font-outfit text-sm font-medium text-auth-text">Riser Details</p>
              <div className="mt-3 flex items-center gap-3">
                <div className="flex h-[53px] w-[53px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 text-sm font-bold uppercase text-text-primary">
                  {initialsFromName(other.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-outfit text-sm font-medium capitalize text-auth-text">{other.name}</p>
                  <p className="truncate font-outfit text-sm capitalize text-dash-text-role">{other.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleConnect()}
                  disabled={connectState !== 'idle'}
                  className="flex h-9 shrink-0 items-center justify-center rounded-[10px] bg-auth-btn px-4 font-outfit text-sm text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {CONNECT_LABEL[connectState]}
                </button>
              </div>
            </div>

            {isUpcomingLike && (
              <div className="rounded-2xl bg-dash-calendar-bg p-5">
                <p className="font-outfit text-sm font-medium text-auth-text">Session Details</p>
                <ul className="mt-3 flex flex-col gap-2 font-outfit text-xs text-dash-text-quiet">
                  <li>A calendar reminder has been sent to your email</li>
                  <li>We&apos;ll remind you 30 mins before the session</li>
                  {paymentHeldInEscrow ? (
                    <li>The Riser&apos;s payment is held securely in escrow</li>
                  ) : (
                    session.payment_status &&
                    PAYMENT_STATUS_META[session.payment_status] && (
                      <li className={PAYMENT_STATUS_META[session.payment_status]!.className}>
                        {PAYMENT_STATUS_META[session.payment_status]!.label}
                      </li>
                    )
                  )}
                </ul>
              </div>
            )}
            {session.status === 'COMPLETED' && <PayoutDetails session={session} />}
          </div>
        </div>

        {isUpcomingLike && onCancelClick && (
          <div className="flex gap-3">
            <button
              type="button"
              aria-label="Cancel session"
              onClick={() => {
                onCancelClick(session);
                onClose();
              }}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[rgba(193,23,11,0.1)] transition-opacity hover:opacity-90"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/cancel-session-icon.png" alt="" className="h-6 w-6 object-contain" aria-hidden />
            </button>
            {canJoin ? (
              <Link
                href={`/video-pre-lobby?session=${session.id}`}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-dash-success-green font-outfit text-sm text-dash-success-green transition-opacity hover:opacity-90"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-[18px] w-[18px]">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l5-3v10l-5-3M4 6h11a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V7a1 1 0 011-1z" />
                </svg>
                Start Session
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="flex h-11 flex-1 cursor-not-allowed items-center justify-center gap-2 rounded-[10px] bg-dash-disabled-bg font-outfit text-sm text-dash-view-profile-text opacity-60"
              >
                Start Session available 5 minutes before start time
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
