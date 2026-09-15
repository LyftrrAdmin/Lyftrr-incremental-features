'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { SESSION_CANCELLATION_REFUND_WINDOW_HOURS } from '@lyftrr/constants';
import { useAuth } from '@/lib/clerk-react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import {
  fetchSession,
  readBookingHandoff,
  type LastBookingHandoff,
  type SessionDetail,
} from '@/lib/sessions';

// This page's own canJoin below only ever distinguishes "before the join
// window" from "joinable" — a session that has already reached a terminal
// state (finished, or never happened) fell into the same "before the join
// window" bucket by default, showing a stale "Join Session will be available
// 5 minutes before start time" for a session that's long since over. These
// mirror SessionCompletedHero's own terminal-state handling.
const TERMINAL_UNCOMPLETABLE_STATUSES = ['CANCELLED', 'EXPIRED', 'NO_SHOW'] as const;
const TERMINAL_REASON_COPY: Record<string, string> = {
  CANCELLED: 'This session was cancelled.',
  NO_SHOW: 'This session was marked as a no-show.',
  EXPIRED: 'This session expired before it started.',
};

const CANCELLATION_POLICY = [
  `Sessions may be cancelled up to ${SESSION_CANCELLATION_REFUND_WINDOW_HOURS} hours before the scheduled start time for a full refund or free rescheduling.`,
  `Cancellations made within ${SESSION_CANCELLATION_REFUND_WINDOW_HOURS} hours of the session are non-refundable.`,
  'Missed sessions (no-shows) are considered completed and cannot be refunded or rescheduled.',
];

function BookingConfirmedCheckIcon() {
  return (
    <svg width="63" height="63" viewBox="0 0 63 63" fill="none" aria-hidden>
      <circle cx="31.5" cy="31.5" r="31.5" className="fill-dash-success-green" />
      <path d="M17 31.5L27 41.5L46 22" stroke="#000000" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function EscrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-6 w-6 text-dash-tag-teal-text">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path strokeLinecap="round" d="M8 11V7a4 4 0 018 0v4" />
    </svg>
  );
}

function AwaitingIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-6 w-6 text-dash-tag-teal-text">
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" d="M12 7v5l3 3" />
    </svg>
  );
}

function formatScheduledAt(iso: string, durationMinutes?: number): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  return durationMinutes ? `${date}, ${time} · ${durationMinutes} min` : `${date}, ${time}`;
}

function BookingConfirmedContent() {
  const { isLoaded, isSignedIn } = useAuth();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session') ?? '';

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [handoff, setHandoff] = useState<LastBookingHandoff | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!sessionId) return;
    setHandoff(readBookingHandoff(sessionId));
  }, [sessionId]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !sessionId) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      try {
        const s = await fetchSession(sessionId, ac.signal);
        if (!ac.signal.aborted) setSession(s);
      } catch {
        if (!ac.signal.aborted) setError(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, sessionId]);

  if (!isLoaded || (isSignedIn && sessionId && loading)) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn || !sessionId || error || !session) {
    return (
      <div className="flex h-[60vh] items-center justify-center px-6">
        <div className="max-w-md text-center">
          <p className="font-outfit text-sm text-dash-text-quiet">
            {!isSignedIn
              ? 'Sign in to view your booking.'
              : !sessionId
                ? 'No booking selected.'
                : 'Could not load this booking.'}
          </p>
          <Link href="/connect-lifter" className="brand-gradient-text mt-3 inline-block font-outfit text-sm font-medium hover:opacity-80">
            Browse lifters →
          </Link>
        </div>
      </div>
    );
  }

  const bookingRef = `#${session.id.slice(0, 8).toUpperCase()}`;
  const lifterName = session.other_party.name;
  const offeringTitle = handoff?.offeringTitle ?? session.topic;
  const scheduledLabel = session.scheduled_at
    ? formatScheduledAt(session.scheduled_at, handoff?.durationMinutes)
    : '—';
  const isPending = session.status === 'PENDING';
  const canJoin = session.status === 'SCHEDULED' || session.status === 'IN_PROGRESS';
  const isCompleted = session.status === 'COMPLETED';
  const isTerminalUncompletable = (TERMINAL_UNCOMPLETABLE_STATUSES as readonly string[]).includes(session.status);

  const instructions = [
    {
      title: 'Escrow Payment Secured',
      description: 'Your payment is held securely in escrow until the session completes.',
      icon: <EscrowIcon />,
    },
    {
      title: isPending ? 'Awaiting Lifter Confirmation' : 'Session Confirmed',
      description: isPending
        ? `We've sent your request to ${lifterName} — you'll be notified once they accept.`
        : `${lifterName} has accepted this session.`,
      icon: <AwaitingIcon />,
    },
  ];

  return (
    <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-8 sm:px-6 lg:px-8 2xl:px-10">
      <div className="flex items-start gap-4">
        <BookingConfirmedCheckIcon />
        <div>
          <h1 className="font-outfit text-2xl font-semibold text-dash-success-text lg:text-[30px]">
            Booking Confirmed!
          </h1>
          <p className="mt-1 font-outfit text-sm text-dash-success-text lg:text-[18px]">
            {/* D189: never unconditionally promise an email — the receipt/confirmation
                email is only ever sent once the state below actually matches (payment
                captured for a receipt, Lifter acceptance for a confirmation), and email
                delivery itself is best-effort, not guaranteed. */}
            {isPending
              ? `Thanks for choosing us! Your request has been sent to ${lifterName} — we'll notify you (and email you, if delivery succeeds) as soon as they respond.`
              : 'Thanks for choosing us! A confirmation has been sent to your email, if delivery succeeds.'}
          </p>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Booking details */}
        <section className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
          <h2 className="flex items-center gap-2 font-outfit text-xl font-semibold text-auth-text lg:text-2xl">
            Booking Details <span className="text-dash-panel-border">|</span>
            <span className="brand-gradient-text">{bookingRef}</span>
          </h2>
          <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Here are the details of your booking</p>

          <div className="brand-gradient-bg mt-6 rounded-[20px] p-px shadow-[0_0_15px_0_rgba(206,206,206,0.25)]">
            <div className="flex flex-col gap-3 rounded-[19px] bg-dash-calendar-bg p-5">
              <h3 className="font-outfit text-lg font-medium text-auth-text">{offeringTitle}</h3>

              {handoff?.category && (
                <span className="inline-flex w-fit items-center justify-center rounded-md bg-dash-tag-teal-bg px-3 py-1 font-outfit text-xs text-dash-tag-teal-text">
                  {handoff.category}
                </span>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 font-outfit text-sm text-dash-text-quiet">
                  {handoff?.durationMinutes && (
                    <span className="flex items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain" aria-hidden />
                      {handoff.durationMinutes} mins
                    </span>
                  )}
                  {handoff?.deliveryFormat && (
                    <span className="flex items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
                      {handoff.deliveryFormat}
                    </span>
                  )}
                </div>
                {handoff && (
                  <p className="font-outfit text-lg text-white">
                    ₹{(handoff.amountPaise / 100).toLocaleString('en-IN')}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-2xl bg-dash-calendar-bg p-5">
            <p className="font-outfit text-[16px] font-medium text-auth-text">Summary</p>
            <div className="mt-3 h-px w-full bg-divider" aria-hidden />

            <p className="mt-4 font-outfit text-sm capitalize text-auth-text">Session with {lifterName}</p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-outfit text-xs text-dash-text-quiet">
              <span>{offeringTitle}</span>
              <span>{scheduledLabel}</span>
            </div>

            {handoff && (
              <>
                <div className="mt-4 h-px w-full bg-divider" aria-hidden />
                <div className="mt-4 flex items-center justify-between">
                  <p className="font-outfit text-sm font-bold text-auth-text">Total Paid</p>
                  <p className="brand-gradient-text font-outfit text-xl">
                    ₹{(handoff.amountPaise / 100).toLocaleString('en-IN')}
                  </p>
                </div>
              </>
            )}
          </div>

          <div className="mt-6 rounded-2xl bg-dash-calendar-bg p-5">
            <div className="flex items-center gap-2">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5 text-white">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 4h12v17l-6-3-6 3V4z" />
              </svg>
              <p className="font-outfit text-[16px] font-medium text-auth-text">Cancellation Policy</p>
            </div>
            <ul className="mt-4 list-disc space-y-1.5 pl-[18px] font-outfit text-xs leading-relaxed text-dash-text-quiet marker:text-dash-text-quiet">
              {CANCELLATION_POLICY.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* Session details */}
        <section className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
          <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Session Details</h2>
          <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Please read these instructions carefully.</p>

          <div className="mt-6 flex flex-col gap-6">
            {instructions.map((item) => (
              <div key={item.title} className="flex items-start gap-4">
                <div className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg">
                  {item.icon}
                </div>
                <div>
                  <p className="font-outfit text-lg font-medium text-auth-text">{item.title}</p>
                  <p className="mt-1 font-outfit text-sm font-light text-dash-text-description">{item.description}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl bg-dash-calendar-bg p-5 sm:flex-row sm:items-center">
            {isCompleted ? (
              <>
                <div>
                  <p className="font-outfit text-sm text-dash-text-quiet">This session has ended</p>
                  <p className="mt-1 font-outfit text-lg font-medium text-auth-text">Your review is waiting</p>
                </div>
                <Link
                  href={`/sessions/completed/${session.id}`}
                  className="flex h-12 shrink-0 items-center gap-2 rounded-[10px] bg-auth-btn px-5 font-outfit text-sm text-white transition-opacity hover:opacity-90"
                >
                  View Session
                </Link>
              </>
            ) : isTerminalUncompletable ? (
              <div>
                <p className="font-outfit text-sm text-dash-text-quiet">This session didn&apos;t happen</p>
                <p className="mt-1 font-outfit text-lg font-medium text-auth-text">
                  {TERMINAL_REASON_COPY[session.status] ?? 'This session is no longer active.'}
                </p>
              </div>
            ) : (
              <>
                <div>
                  <p className="font-outfit text-sm text-dash-text-quiet">
                    {canJoin ? 'Ready to join' : 'Join Session will be available'}
                  </p>
                  <p className="mt-1 font-outfit text-lg font-medium text-auth-text">
                    {canJoin ? 'Once the Lifter is ready' : '5 minutes before start time'}
                  </p>
                </div>
                {canJoin ? (
                  <Link
                    href={`/video-pre-lobby?session=${session.id}`}
                    className="flex h-12 shrink-0 items-center gap-2 rounded-[10px] bg-auth-btn px-5 font-outfit text-sm text-white transition-opacity hover:opacity-90"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-[18px] w-[18px]">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l5-3v10l-5-3M4 6h11a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V7a1 1 0 011-1z" />
                    </svg>
                    Join Session
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="flex h-12 shrink-0 cursor-not-allowed items-center gap-2 rounded-[10px] bg-dash-disabled-bg px-5 font-outfit text-sm text-dash-text-quiet"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-[18px] w-[18px]">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l5-3v10l-5-3M4 6h11a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V7a1 1 0 011-1z" />
                    </svg>
                    Join Session
                  </button>
                )}
              </>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/connect-lifter"
              className="brand-gradient-bg flex h-12 flex-1 items-center justify-center rounded-[10px] p-px transition-opacity hover:opacity-90"
            >
              <span className="flex h-full w-full items-center justify-center rounded-[9px] bg-dash-view-profile-bg font-outfit text-sm text-dash-view-profile-text">
                Keep Exploring
              </span>
            </Link>
            <Link
              href="/sessions/upcoming"
              className="flex h-12 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
            >
              View My Sessions
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function BookingConfirmedPage() {
  return (
    <div className="min-h-screen bg-dash-header-bg">
      <DashboardTopBar />
      <Suspense
        fallback={
          <div className="flex h-[60vh] items-center justify-center">
            <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
          </div>
        }
      >
        <BookingConfirmedContent />
      </Suspense>
    </div>
  );
}
