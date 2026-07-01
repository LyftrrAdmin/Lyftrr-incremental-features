'use client';

import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const BOOKING_ID = '#BKLF928392';
const TOTAL_AMOUNT = 1500;

const FEE_ITEMS = [
  { label: 'Session Fee', value: '₹2,500' },
  { label: 'Platform Fee', value: '₹125' },
  { label: 'GST (18%)', value: '₹477' },
] as const;

const CANCELLATION_POLICY = [
  'Sessions may be cancelled up to 24 hours before the scheduled start time for a full refund or free rescheduling.',
  'Cancellations made within 24 hours of the session are non-refundable.',
  'Missed sessions (no-shows) are considered completed and cannot be refunded or rescheduled.',
];

const SESSION_INSTRUCTIONS = [
  {
    title: 'Calendar Invite Sent',
    description: 'A calendar invite has been sent on your email.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-6 w-6 text-dash-tag-teal-text">
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path strokeLinecap="round" d="M3 9h18M8 3v4M16 3v4" />
      </svg>
    ),
  },
  {
    title: 'Session Reminder Scheduled',
    description: 'We will remind you 30 minutes before the session.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-6 w-6 text-dash-tag-teal-text">
        <rect x="4" y="6" width="16" height="14" rx="2" />
        <circle cx="12" cy="13" r="3" />
        <path strokeLinecap="round" d="M9 3h6" />
      </svg>
    ),
  },
  {
    title: 'Escrow Payment Secured',
    description: 'Your payment is held securely in Escrow.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-6 w-6 text-dash-tag-teal-text">
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path strokeLinecap="round" d="M8 11V7a4 4 0 018 0v4" />
      </svg>
    ),
  },
] as const;

function BookingConfirmedCheckIcon() {
  return (
    <svg width="63" height="63" viewBox="0 0 63 63" fill="none" aria-hidden>
      <circle cx="31.5" cy="31.5" r="31.5" className="fill-dash-success-green" />
      <path d="M17 31.5L27 41.5L46 22" stroke="#000000" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function BookingConfirmedPage() {
  return (
    <div className="min-h-screen bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-8 sm:px-6 lg:px-8 2xl:px-10">
        <div className="flex items-start gap-4">
          <BookingConfirmedCheckIcon />
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-dash-success-text lg:text-[30px]">
              Booking Confirmed!
            </h1>
            <p className="mt-1 font-outfit text-sm text-dash-success-text lg:text-[18px]">
              Thanks for choosing us! You will receive a confirmation on your email shortly.
            </p>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Booking details */}
          <section className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
            <h2 className="flex items-center gap-2 font-outfit text-xl font-semibold text-auth-text lg:text-2xl">
              Booking Details <span className="text-dash-panel-border">|</span>
              <span className="brand-gradient-text">{BOOKING_ID}</span>
            </h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Here are the details of your booking</p>

            <div className="brand-gradient-bg mt-6 rounded-[20px] p-px shadow-[0_0_15px_0_rgba(206,206,206,0.25)]">
              <div className="flex flex-col gap-3 rounded-[19px] bg-dash-calendar-bg p-5">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-outfit text-lg font-medium text-auth-text">SQLs for PMs Bootcamp</h3>
                  <span className="flex shrink-0 items-center gap-1 rounded-md bg-dash-insight-tag-bg px-2.5 py-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] object-contain" aria-hidden />
                    <span className="brand-gradient-text font-outfit text-sm">4.8</span>
                  </span>
                </div>

                <span className="inline-flex w-fit items-center justify-center rounded-md bg-dash-tag-teal-bg px-3 py-1 font-outfit text-xs text-dash-tag-teal-text">
                  Skill Building
                </span>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-4 font-outfit text-sm text-dash-text-quiet">
                    <span className="flex items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain" aria-hidden />
                      60 mins
                    </span>
                    <span className="flex items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
                      Video Meet
                    </span>
                  </div>
                  <p className="font-outfit text-lg text-white">Rs. 1500</p>
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-2xl bg-dash-calendar-bg p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-outfit text-[16px] font-medium text-auth-text">Summary</p>
                <button
                  type="button"
                  className="flex h-9 items-center gap-2 rounded-xl bg-auth-btn px-4 font-outfit text-sm text-white transition-opacity hover:opacity-90"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v12m0 0l-4-4m4 4l4-4M5 20h14" />
                  </svg>
                  Download Invoice
                </button>
              </div>
              <div className="mt-3 h-px w-full bg-divider" aria-hidden />

              <p className="mt-4 font-outfit text-sm text-auth-text">Session with Arun Kumar</p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-outfit text-xs text-dash-text-quiet">
                <span>1:1 Career Strategy Session</span>
                <span>30 April 2026, 2:00 PM · 60 min</span>
              </div>

              <div className="mt-4 h-px w-full bg-divider" aria-hidden />

              <div className="mt-4 flex flex-col gap-2.5">
                {FEE_ITEMS.map((row) => (
                  <div key={row.label} className="flex items-center justify-between font-outfit text-sm">
                    <span className="text-dash-text-quiet">{row.label}</span>
                    <span className="text-auth-text">{row.value}</span>
                  </div>
                ))}
              </div>

              <div className="mt-4 h-px w-full bg-divider" aria-hidden />

              <div className="mt-4 flex items-center justify-between">
                <p className="font-outfit text-sm font-bold text-auth-text">Total</p>
                <p className="brand-gradient-text font-outfit text-xl">Rs.{TOTAL_AMOUNT}</p>
              </div>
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
              {SESSION_INSTRUCTIONS.map((item) => (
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
              <div>
                <p className="font-outfit text-sm text-dash-text-quiet">Join Session will be available</p>
                <p className="mt-1 font-outfit text-lg font-medium text-auth-text">30 minutes before start time</p>
              </div>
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
                href="/sessions-upcoming"
                className="flex h-12 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
              >
                View My Sessions
              </Link>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
