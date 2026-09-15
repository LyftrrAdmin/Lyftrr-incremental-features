'use client';

import Link from 'next/link';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth, useUser } from '@/lib/clerk-react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { UpgradePrompt } from '@/components/ui/UpgradePrompt';
import { usePlan } from '@/contexts/PlanContext';
import { SESSION_TOPIC_NOTES_MAX_LENGTH } from '@lyftrr/constants';
import {
  fetchLifterAvailability,
  fetchLifterProfile,
  type LifterAvailability,
  type LifterProfile,
} from '@/lib/connect';
import { bookSession, cancelSession, saveBookingHandoff, verifySessionPayment } from '@/lib/sessions';
import { openOrderCheckout } from '@/lib/razorpay-checkout';

// Offering category chips cycle through the four Figma tag palettes (same as the lifter profile).
const TAG_STYLES = [
  { text: 'text-dash-tag-teal-text', bg: 'bg-dash-tag-teal-bg' },
  { text: 'text-dash-tag-purple-text', bg: 'bg-dash-tag-purple-bg' },
  { text: 'text-dash-tag-gold-text', bg: 'bg-dash-tag-gold-bg' },
  { text: 'text-dash-tag-blue-text', bg: 'bg-dash-tag-blue-bg' },
] as const;

const DELIVERY_LABEL: Record<string, string> = {
  video_call: 'Video Meet',
  async_feedback: 'Async Feedback',
  chat: 'Chat',
};

const WEEKDAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

const SLOT_STEP_MINUTES = 30;

function humanize(key: string): string {
  return key
    .split('_')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** Local calendar date key, e.g. "2026-07-06". */
function localDateKey(d: Date): string {
  return d.toLocaleDateString('en-CA');
}

function formatTimeLabel(d: Date): string {
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
}

/**
 * Discrete bookable start times for one calendar day: every 30 min inside an
 * open slot where start + duration still fits, and not in the past.
 */
function chipsForDay(
  slots: { start: Date; end: Date }[],
  durationMinutes: number,
): Date[] {
  const now = Date.now();
  const starts: Date[] = [];
  for (const slot of slots) {
    for (
      let t = slot.start.getTime();
      t + durationMinutes * 60_000 <= slot.end.getTime();
      t += SLOT_STEP_MINUTES * 60_000
    ) {
      if (t > now && !starts.some((s) => s.getTime() === t)) starts.push(new Date(t));
    }
  }
  return starts.sort((a, b) => a.getTime() - b.getTime());
}

type CalendarCell = { day: number; month: 'prev' | 'current' | 'next' };

function buildCalendarCells(year: number, month: number): CalendarCell[] {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekdayMondayStart = (new Date(year, month, 1).getDay() + 6) % 7;
  const prevMonthDays = new Date(year, month, 0).getDate();
  const cells: CalendarCell[] = [];
  for (let index = firstWeekdayMondayStart; index > 0; index -= 1) {
    cells.push({ day: prevMonthDays - index + 1, month: 'prev' });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ day, month: 'current' });
  }
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({ day: nextDay, month: 'next' });
    nextDay += 1;
  }
  return cells;
}

function CalendarNavChevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg width="5" height="10" viewBox="0 0 5 10" fill="none" aria-hidden>
      <path
        d={direction === 'left' ? 'M4 1L1 5L4 9' : 'M1 1L4 5L1 9'}
        stroke="#99A1AF"
        strokeWidth="1.67"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const BOOKING_ERROR_MESSAGES: Record<string, string> = {
  plan_upgrade_required: 'Booking sessions is available on the Rise plan.',
  slot_unavailable: 'That time was just taken — please pick another slot.',
  weekly_cap_reached: 'This lifter is fully booked that week — try another week.',
  already_requested: 'You already have a pending request with this lifter for that time.',
  proposed_time_in_past: 'That time has already passed — please pick another slot.',
  offering_not_found: 'This offering is no longer available.',
};

function OfferingCard({
  offering,
  index,
  selected,
  onSelect,
}: {
  offering: LifterProfile['offerings'][number];
  index: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const tagStyle = TAG_STYLES[index % TAG_STYLES.length]!;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`rounded-[20px] text-left transition-shadow ${
        selected ? 'brand-gradient-bg p-px shadow-[0_0_15px_0_rgba(206,206,206,0.25)]' : 'bg-dash-calendar-bg'
      }`}
    >
      <div className="flex flex-col gap-3 rounded-[19px] bg-dash-calendar-bg p-5">
        <h3 className="font-outfit text-lg font-medium text-auth-text">{offering.title}</h3>

        <span className={`inline-flex w-fit items-center justify-center rounded-md px-3 py-1 font-outfit text-xs ${tagStyle.bg} ${tagStyle.text}`}>
          {humanize(offering.category)}
        </span>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 font-outfit text-sm text-dash-text-quiet">
            <span className="flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain" aria-hidden />
              {offering.duration_minutes} mins
            </span>
            <span className="flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
              {DELIVERY_LABEL[offering.delivery_format] ?? humanize(offering.delivery_format)}
            </span>
          </div>
          <p className="font-outfit text-lg text-white">₹{offering.price_inr.toLocaleString('en-IN')}</p>
        </div>
      </div>
    </button>
  );
}

function BookSessionContent() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { plan, loading: planLoading } = usePlan();
  const bookingLocked = !planLoading && plan === 'discover';
  const searchParams = useSearchParams();
  const lifterId = searchParams.get('lifter') ?? '';
  const preselectedOfferingId = searchParams.get('offering');

  const [profile, setProfile] = useState<LifterProfile | null>(null);
  // D182: reaching this page directly by URL for your own Lifter profile
  // (e.g. a stale link, or a "both" account) must not present a fillable
  // form that only fails at the very last step — the entry points on the
  // profile page already hide/disable Book Session for this case, so this
  // is the same gate applied here as defense-in-depth.
  const selfBookingLocked = profile?.is_own_profile === true;
  const [availability, setAvailability] = useState<LifterAvailability | null>(null);
  const [monthDate, setMonthDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedOfferingId, setSelectedOfferingId] = useState<string | null>(preselectedOfferingId);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [selectedStart, setSelectedStart] = useState<Date | null>(null);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [booking, setBooking] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const bookingErrorRef = useRef<HTMLParagraphElement>(null);

  // Profile (offerings + lifter name)
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !lifterId) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      try {
        const p = await fetchLifterProfile(lifterId, ac.signal);
        if (ac.signal.aborted) return;
        setProfile(p);
        setSelectedOfferingId((prev) => prev ?? p.offerings[0]?.id ?? null);
      } catch (err: unknown) {
        if (ac.signal.aborted) return;
        setPageError(
          err instanceof Error && err.message === 'not_found'
            ? 'This lifter could not be found.'
            : 'Could not load booking details.',
        );
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, lifterId]);

  // Open slots for the visible month
  const loadAvailability = useCallback(
    async (signal?: AbortSignal) => {
      const from = localDateKey(
        monthDate.getTime() < Date.now() ? new Date() : monthDate,
      );
      const to = localDateKey(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0));
      if (from > to) {
        setAvailability(null);
        return;
      }
      setSlotsLoading(true);
      try {
        const a = await fetchLifterAvailability(lifterId, { from, to }, signal);
        if (!signal?.aborted) setAvailability(a);
      } catch {
        if (!signal?.aborted) setAvailability(null);
      } finally {
        if (!signal?.aborted) setSlotsLoading(false);
      }
    },
    [lifterId, monthDate],
  );

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !lifterId) return;
    const ac = new AbortController();
    void loadAvailability(ac.signal);
    return () => ac.abort();
  }, [isLoaded, isSignedIn, lifterId, loadAvailability]);

  const selectedOffering = profile?.offerings.find((o) => o.id === selectedOfferingId) ?? null;

  // Slots grouped by the riser's local calendar date, as Date ranges.
  const slotsByDate = useMemo(() => {
    const map = new Map<string, { start: Date; end: Date }[]>();
    for (const slot of availability?.open_slots ?? []) {
      const start = new Date(slot.start_utc);
      const end = new Date(slot.end_utc);
      const key = localDateKey(start);
      const list = map.get(key) ?? [];
      list.push({ start, end });
      map.set(key, list);
    }
    return map;
  }, [availability]);

  const bookableDates = useMemo(() => {
    if (!selectedOffering) return new Set<string>();
    const set = new Set<string>();
    for (const [key, slots] of slotsByDate) {
      if (chipsForDay(slots, selectedOffering.duration_minutes).length > 0) set.add(key);
    }
    return set;
  }, [slotsByDate, selectedOffering]);

  // Keep the selected day valid; default to the first bookable day of the month.
  useEffect(() => {
    if (selectedDateKey && bookableDates.has(selectedDateKey)) return;
    const first = [...bookableDates].sort()[0] ?? null;
    setSelectedDateKey(first);
    setSelectedStart(null);
  }, [bookableDates, selectedDateKey]);

  const timeChips = useMemo(() => {
    if (!selectedOffering || !selectedDateKey) return [];
    return chipsForDay(slotsByDate.get(selectedDateKey) ?? [], selectedOffering.duration_minutes);
  }, [slotsByDate, selectedDateKey, selectedOffering]);

  const monthLabel = monthDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const calendarCells = useMemo(
    () => buildCalendarCells(monthDate.getFullYear(), monthDate.getMonth()),
    [monthDate],
  );
  const isCurrentMonth =
    monthDate.getFullYear() === new Date().getFullYear() && monthDate.getMonth() === new Date().getMonth();

  const changeMonth = (delta: number) => {
    setMonthDate((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
    setSelectedDateKey(null);
    setSelectedStart(null);
  };

  const selectedDateLabel = selectedDateKey
    ? new Date(`${selectedDateKey}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })
    : null;

  const proceed = async () => {
    if (!selectedOffering || !selectedStart || !profile || booking) return;
    setBooking(true);
    setBookingError(null);
    try {
      const result = await bookSession({
        offering_id: selectedOffering.id,
        proposed_time: selectedStart.toISOString(),
        topic_notes: notes.trim() || undefined,
      });
      saveBookingHandoff({
        sessionId: result.id,
        offeringTitle: selectedOffering.title,
        category: humanize(selectedOffering.category),
        durationMinutes: selectedOffering.duration_minutes,
        deliveryFormat: DELIVERY_LABEL[selectedOffering.delivery_format] ?? humanize(selectedOffering.delivery_format),
        amountPaise: result.payment.amount,
        lifterName: profile.name,
        scheduledAt: selectedStart.toISOString(),
      });
      await openOrderCheckout({
        orderId: result.payment.orderId,
        amountPaise: result.payment.amount,
        userName: user?.fullName ?? '',
        userEmail: user?.primaryEmailAddress?.emailAddress ?? '',
        planDisplayName: selectedOffering.title,
        onSuccess: async (response) => {
          // Best-effort: verify synchronously so booking-confirmed can show a definite
          // "paid" state immediately. Payment already succeeded on Razorpay's side by this
          // point, so a verify failure (network hiccup, slow client) must not block
          // navigation or imply the booking failed — the webhook reconciles it either way.
          if (response.razorpay_order_id) {
            try {
              await verifySessionPayment(result.id, {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              });
            } catch (err) {
              console.error('[book-session] verify-payment failed, relying on webhook', err);
            }
          }
          router.push(`/booking-confirmed?session=${result.id}`);
        },
        onDismiss: () => {
          // The session row (and the Lifter-visible request it produces) was
          // already created by bookSession() above, before checkout even
          // opened — closing the modal without paying must not leave that
          // request sitting in the Lifter's queue for up to 24h looking live.
          // Cancel it for real now; best-effort (a cleanup failure here must
          // never block the Riser from retrying), the response-expiry sweep
          // remains the backstop if this call itself fails.
          cancelSession(result.id, 'payment_not_completed').catch((err) => {
            console.error('[book-session] failed to cancel unpaid session request', err);
          });
          setBooking(false);
          setBookingError('Payment was not completed, so this request has been cancelled. Pick your slot again to retry.');
          requestAnimationFrame(() => bookingErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
          void loadAvailability();
        },
      });
    } catch (err: unknown) {
      setBooking(false);
      const code = err instanceof Error ? err.message : '';
      setBookingError(BOOKING_ERROR_MESSAGES[code] ?? 'Could not book this session. Please try again.');
      requestAnimationFrame(() => bookingErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      if (code === 'slot_unavailable' || code === 'proposed_time_in_past') {
        setSelectedStart(null);
        void loadAvailability();
      }
    }
  };

  if (!isLoaded || (isSignedIn && loading && !pageError)) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn || !lifterId || pageError || !profile) {
    return (
      <div className="flex h-[60vh] items-center justify-center px-6">
        <div className="max-w-md text-center">
          <p className="font-outfit text-sm text-dash-text-quiet">
            {!isSignedIn
              ? 'Sign in to book a session.'
              : !lifterId
                ? 'No lifter selected — pick a lifter to book with.'
                : pageError ?? 'Could not load booking details.'}
          </p>
          <Link href="/connect-lifter" className="brand-gradient-text mt-3 inline-block font-outfit text-sm font-medium hover:opacity-80">
            Browse lifters →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Book a Session</h1>
        <nav aria-label="Breadcrumb" className="flex flex-wrap shrink-0 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          <Link href={RISER_HOME_URL} className="hover:opacity-80">
            Home
          </Link>
          <span className="mx-2">&gt;&gt;</span>
          <Link href="/connect-lifter" className="hover:opacity-80">
            Connect
          </Link>
          <span className="mx-2">&gt;&gt;</span>
          <Link href={`/lifter/${profile.lifter_id}`} className="capitalize hover:opacity-80">
            {profile.name}
          </Link>
          <span className="mx-2">&gt;&gt;</span>
          <span>Book Session</span>
        </nav>
      </div>

      {bookingLocked && (
        <div className="mt-6 rounded-[20px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
          <UpgradePrompt message="Booking sessions is available on the Rise plan." />
        </div>
      )}

      {!bookingLocked && selfBookingLocked && (
        <div className="mt-6 rounded-[20px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
          <p className="font-outfit text-sm text-dash-badge-red">
            You can&apos;t book a session with yourself.
          </p>
        </div>
      )}

      {/* D38/D182: reaching this page directly by URL on a locked plan, or for
          your own Lifter profile, must not leave the offering picker,
          calendar, time slots, or Proceed button interactive underneath the
          banner above — a single fieldset disables every control natively,
          same pattern as D89 on connect-lifter. */}
      <fieldset
        disabled={bookingLocked || selfBookingLocked}
        className={`mt-6 grid grid-cols-1 gap-6 border-0 p-0 lg:grid-cols-2 ${bookingLocked || selfBookingLocked ? 'pointer-events-none opacity-40' : ''}`}
      >
        <section className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
          <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Select Offering</h2>
          <p className="mt-1 font-outfit text-sm capitalize text-dash-text-quiet">
            Sessions offered by {profile.name}
          </p>

          {profile.offerings.length > 0 ? (
            <div className="mt-6 flex flex-col gap-5">
              {profile.offerings.map((offering, index) => (
                <OfferingCard
                  key={offering.id}
                  offering={offering}
                  index={index}
                  selected={selectedOfferingId === offering.id}
                  onSelect={() => {
                    setSelectedOfferingId(offering.id);
                    setSelectedStart(null);
                  }}
                />
              ))}
            </div>
          ) : (
            <p className="mt-6 font-outfit text-sm text-dash-text-quiet">
              This lifter has no active offerings yet.
            </p>
          )}
        </section>

        <section className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
          <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Pick Date &amp; Time</h2>
          <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Select the date and time that best suits you</p>

          <div className="mt-6">
            <div className="rounded-[20px] border-[0.67px] border-white/10 bg-dash-calendar-bg p-5 shadow-[0_20px_25px_-5px_rgba(0,0,0,0.1),0_8px_10px_-6px_rgba(0,0,0,0.1)]">
              <div className="mb-4 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => changeMonth(-1)}
                  disabled={isCurrentMonth}
                  className="flex h-5 w-5 items-center justify-center transition-opacity hover:opacity-80 disabled:opacity-30"
                  aria-label="Previous month"
                >
                  <CalendarNavChevron direction="left" />
                </button>
                <p className="font-outfit text-lg font-semibold text-white">{monthLabel}</p>
                <button
                  type="button"
                  onClick={() => changeMonth(1)}
                  className="flex h-5 w-5 items-center justify-center transition-opacity hover:opacity-80"
                  aria-label="Next month"
                >
                  <CalendarNavChevron direction="right" />
                </button>
              </div>

              <div className="mb-2 grid grid-cols-7 place-items-center gap-y-1">
                {WEEKDAY_LABELS.map((label) => (
                  <div key={label} className="flex h-8 items-center justify-center font-outfit text-[11px] font-medium uppercase tracking-wide text-dash-text-quiet">
                    {label}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 place-items-center gap-y-1">
                {calendarCells.map((cell, index) => {
                  if (cell.month !== 'current') {
                    return (
                      <div
                        key={`${cell.month}-${cell.day}-${index}`}
                        className="flex h-9 w-9 cursor-default items-center justify-center rounded-full font-outfit text-sm font-medium text-dash-calendar-muted"
                        aria-hidden
                      >
                        {cell.day}
                      </div>
                    );
                  }

                  const key = localDateKey(new Date(monthDate.getFullYear(), monthDate.getMonth(), cell.day));
                  const bookable = bookableDates.has(key);
                  const selected = selectedDateKey === key;

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setSelectedDateKey(key);
                        setSelectedStart(null);
                      }}
                      disabled={!bookable}
                      className={`flex h-9 w-9 items-center justify-center rounded-full font-outfit text-sm font-medium transition-colors ${
                        selected
                          ? 'brand-gradient-bg text-white'
                          : bookable
                            ? 'text-dash-tag-teal-text hover:bg-dash-calendar-hover-bg'
                            : 'cursor-default text-dash-calendar-muted'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {slotsLoading ? (
            <p className="mt-6 font-outfit text-sm text-dash-text-quiet">Checking availability…</p>
          ) : bookableDates.size === 0 ? (
            <p className="mt-6 font-outfit text-sm text-dash-text-quiet">
              No open slots this month — try the next month.
            </p>
          ) : (
            <>
              <p className="mt-6 font-outfit text-lg text-auth-text">
                Time Slots available for <span className="font-medium">{selectedDateLabel}</span>
              </p>

              <div className="mt-3 rounded-[20px] bg-dash-calendar-bg px-6 py-5">
                <div className="flex flex-wrap items-center gap-3">
                  {timeChips.map((start) => {
                    const active = selectedStart?.getTime() === start.getTime();
                    return (
                      <button
                        key={start.toISOString()}
                        type="button"
                        onClick={() => setSelectedStart(start)}
                        className={`flex h-8 min-w-[94px] items-center justify-center rounded-lg px-2 transition-colors ${
                          active
                            ? 'border-[0.5px] border-brand-cyan bg-[rgba(11,61,74,0.25)]'
                            : 'border-0 bg-dash-insight-tag-bg hover:opacity-90'
                        }`}
                      >
                        <span className="brand-gradient-text font-outfit text-sm">{formatTimeLabel(start)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <div className="mt-6">
            <label htmlFor="book-session-expectations" className="font-outfit text-sm font-semibold text-dash-label-text">
              Expectations (optional)
            </label>
            <textarea
              id="book-session-expectations"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={SESSION_TOPIC_NOTES_MAX_LENGTH}
              placeholder="Share what you hope to get out of this session..."
              className="mt-3 h-[137px] w-full resize-none rounded-xl bg-auth-input px-4 py-3 font-outfit text-[16px] text-auth-placeholder outline-none placeholder:text-auth-placeholder/60"
            />
          </div>

          {bookingError && (
            <p ref={bookingErrorRef} className="mt-4 font-outfit text-sm text-dash-badge-red" role="alert">
              {bookingError}
              {bookingError === BOOKING_ERROR_MESSAGES['plan_upgrade_required'] && (
                <Link href="/settings/subscription" className="brand-gradient-text ml-2 font-medium hover:opacity-80">
                  Upgrade plan →
                </Link>
              )}
            </p>
          )}

          <div className="mt-6 h-px w-full bg-dash-card-divider" aria-hidden />

          <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-outfit text-sm text-auth-text">Price</p>
              <p className="mt-1 font-outfit text-2xl text-white">
                {selectedOffering ? `₹${selectedOffering.price_inr.toLocaleString('en-IN')}` : '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void proceed()}
              disabled={!selectedOffering || !selectedStart || booking || bookingLocked || selfBookingLocked}
              className="group flex h-[44px] items-center justify-center rounded-[10px] bg-auth-btn px-6 font-outfit text-sm text-white transition-colors duration-200 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-auth-btn"
            >
              <span className="transition-colors duration-200 group-hover:text-dash-tab-active-text">
                {booking ? 'Processing…' : 'Proceed to Payment'}
              </span>
            </button>
          </div>
        </section>
      </fieldset>
    </main>
  );
}

export default function BookSessionPage() {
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
        <BookSessionContent />
      </Suspense>
    </div>
  );
}
