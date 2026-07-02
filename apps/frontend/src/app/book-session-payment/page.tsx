'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

type PaymentMethod = 'upi' | 'card' | 'netbanking';

const FEE_ITEMS = [
  { label: 'Session Fee', value: '₹2,500' },
  { label: 'Platform Fee', value: '₹125' },
  { label: 'GST (18%)', value: '₹477' },
] as const;

const TRUST_ITEMS = [
  {
    title: 'Full Refund',
    description: 'Get a full refund on cancellation made 3 days before the session',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-2.5 w-2.5 text-dash-tag-teal-text">
        <path strokeLinecap="round" d="M12 8v4l2.5 2.5" />
      </svg>
    ),
  },
  {
    title: 'Cancel Anytime',
    description: 'You can cancel or change your plan at any time.',
    icon: (
      // eslint-disable-next-line @next/next/no-img-element
      <img src="/images/trust-cancel-icon.png" alt="" className="h-[18px] w-[18px] object-contain" aria-hidden />
    ),
  },
  {
    title: 'Secure Payments',
    description: 'Your payment information is encrypted and safe.',
    icon: (
      // eslint-disable-next-line @next/next/no-img-element
      <img src="/images/trust-lock-icon.png" alt="" className="h-[21px] w-4 object-contain" aria-hidden />
    ),
  },
  {
    title: 'No Hidden Changes',
    description: 'Transparent pricing. No surprises.',
    icon: (
      // eslint-disable-next-line @next/next/no-img-element
      <img src="/images/trust-verified-icon.png" alt="" className="h-5 w-5 object-contain" aria-hidden />
    ),
  },
] as const;

function PaymentOptionIndicator({ selected }: { selected: boolean }) {
  if (selected) {
    return (
      <span className="brand-gradient-bg flex h-5 w-5 shrink-0 items-center justify-center rounded-full shadow-[0_4px_20px_0_rgba(0,0,0,0.06)]">
        <span className="h-3.5 w-3.5 rounded-full bg-white" aria-hidden />
      </span>
    );
  }
  return <span className="h-5 w-5 shrink-0 rounded-full bg-white/10" aria-hidden />;
}

function PaymentOptionRow({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className={selected ? 'brand-gradient-bg rounded-[10px] p-px' : 'rounded-[10px] bg-dash-insight-tag-bg'}>
      <button
        type="button"
        onClick={onSelect}
        className="flex h-14 w-full items-center gap-3 rounded-[9px] bg-dash-insight-tag-bg px-4 text-left"
      >
        <PaymentOptionIndicator selected={selected} />
        {children}
      </button>
    </div>
  );
}

export default function BookSessionPaymentPage() {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [upiId, setUpiId] = useState('priya@okaxis');
  const totalAmount = 1500;

  return (
    <div className="min-h-screen bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Book a Session</h1>
          <nav aria-label="Breadcrumb" className="flex flex-wrap shrink-0 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
              Home
            </Link>
            <span className="mx-2">&gt;&gt;</span>
            <Link href="/connect-lifter" className="hover:opacity-80">
              Connect
            </Link>
            <span className="mx-2">&gt;&gt;</span>
            <Link href="/lifter-details" className="hover:opacity-80">
              Lifters Detail
            </Link>
            <span className="mx-2">&gt;&gt;</span>
            <Link href="/book-session" className="hover:opacity-80">
              Book Session
            </Link>
          </nav>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Booking summary */}
          <section className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Booking Summary</h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Go through the details before making payment</p>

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
              <p className="font-outfit text-[16px] font-medium text-auth-text">Order Summary</p>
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
                <p className="brand-gradient-text font-outfit text-xl">Rs.{totalAmount}</p>
              </div>
              <p className="mt-3 flex items-center gap-1.5 font-outfit text-xs text-accent-green">
                🔒 Escrow: funds held securely, released after session
              </p>
            </div>
          </section>

          {/* Payment method */}
          <section className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Payment Method</h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Select the payment method</p>

            <div className="mt-6 rounded-xl bg-dash-calendar-bg p-5">
              <div className="flex flex-col gap-4">
                <PaymentOptionRow selected={paymentMethod === 'upi'} onSelect={() => setPaymentMethod('upi')}>
                  <span className="flex items-center gap-3 font-outfit">
                    <span className="text-sm font-semibold text-auth-text">UPI</span>
                    <span className="text-xs text-dash-text-quiet">(PhonePe, GPay, Paytm, BHIM)</span>
                  </span>
                </PaymentOptionRow>

                {paymentMethod === 'upi' && (
                  <div className="flex flex-col gap-2">
                    <label htmlFor="upi-id" className="font-outfit text-sm font-semibold text-dash-label-text">
                      UPI ID
                    </label>
                    <div className="flex h-[58px] items-center rounded-lg bg-auth-input px-4">
                      <input
                        id="upi-id"
                        type="text"
                        value={upiId}
                        onChange={(event) => setUpiId(event.target.value)}
                        className="w-full border-none bg-transparent font-outfit text-sm text-auth-text outline-none"
                      />
                    </div>
                  </div>
                )}

                <PaymentOptionRow selected={paymentMethod === 'card'} onSelect={() => setPaymentMethod('card')}>
                  <span className="font-outfit text-[16px] font-medium text-auth-text">Credit/Debit Card</span>
                </PaymentOptionRow>

                <PaymentOptionRow selected={paymentMethod === 'netbanking'} onSelect={() => setPaymentMethod('netbanking')}>
                  <span className="font-outfit text-[16px] font-medium text-auth-text">Net Banking</span>
                </PaymentOptionRow>
              </div>

              <button
                type="button"
                className="mt-6 flex h-12 w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
              >
                Pay Rs. {totalAmount} Securely
              </button>
            </div>
          </section>
        </div>

        {/* Trust band */}
        <section className="relative mt-10 overflow-hidden rounded-[40px] border border-white/10 bg-dash-card-bg p-8 sm:p-10">
          <div className="pointer-events-none absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/career-journey-grid.png"
              alt=""
              className="absolute left-1/2 top-0 h-[145%] w-full origin-top -translate-x-1/2 object-cover object-top [transform:translateX(-50%)_perspective(520px)_rotateX(52deg)]"
              aria-hidden
            />
          </div>

          <div className="relative">
            <h2 className="text-center font-outfit text-xl font-semibold text-auth-text lg:text-2xl">
              Safe. Secure. Hassle Free.
            </h2>

            <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-2">
              {TRUST_ITEMS.map((item) => (
                <div key={item.title} className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg">
                    {item.icon}
                  </div>
                  <div>
                    <h3 className="font-outfit text-lg font-medium text-auth-text">{item.title}</h3>
                    <p className="mt-1 font-outfit text-sm font-light text-dash-text-description">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
