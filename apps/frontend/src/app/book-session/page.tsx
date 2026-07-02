'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const SESSION_TAG_STYLES = {
  'Skill Building': { text: 'text-dash-tag-teal-text', bg: 'bg-dash-tag-teal-bg' },
  Strategy: { text: 'text-dash-tag-purple-text', bg: 'bg-dash-tag-purple-bg' },
  Review: { text: 'text-dash-tag-gold-text', bg: 'bg-dash-tag-gold-bg' },
  'Interview Prep': { text: 'text-dash-tag-blue-text', bg: 'bg-dash-tag-blue-bg' },
} as const;

const OFFERINGS = [
  { title: 'SQLs for PMs Bootcamp', tag: 'Skill Building' as const, price: 1500 },
  { title: 'Career Strategy Session', tag: 'Strategy' as const, price: 1500 },
  { title: 'Resume + Portfolio Review', tag: 'Review' as const, price: 1500 },
  { title: 'Mock PM Interview', tag: 'Interview Prep' as const, price: 1500 },
];

const TIME_SLOTS = ['10:00 AM', '2:00 PM', '4:00 PM', '6:00 PM'] as const;

const CALENDAR_MONTH_LABEL = 'Feb 2026';
const CALENDAR_YEAR = 2026;
const CALENDAR_MONTH = 1; // February (0-indexed)
const CALENDAR_DAYS_IN_MONTH = 28;

const WEEKDAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

type CalendarCell = {
  day: number;
  month: 'prev' | 'current' | 'next';
};

function buildCalendarCells(year: number, month: number, daysInMonth: number): CalendarCell[] {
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

function isWeekend(year: number, month: number, day: number) {
  const weekday = new Date(year, month, day).getDay();
  return weekday === 0 || weekday === 6;
}

function formatSelectedDateLabel(day: number) {
  return `February ${day}th`;
}

function CalendarNavChevron({ direction }: { direction: 'left' | 'right' | 'double-right' }) {
  if (direction === 'double-right') {
    return (
      <span className="flex items-center gap-0.5" aria-hidden>
        <svg width="5" height="10" viewBox="0 0 5 10" fill="none" className="shrink-0">
          <path d="M1 1L4 5L1 9" stroke="#99A1AF" strokeWidth="1.67" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <svg width="5" height="10" viewBox="0 0 5 10" fill="none" className="shrink-0">
          <path d="M1 1L4 5L1 9" stroke="#99A1AF" strokeWidth="1.67" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }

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

function OfferingCard({
  offering,
  selected,
  onSelect,
}: {
  offering: (typeof OFFERINGS)[number];
  selected: boolean;
  onSelect: () => void;
}) {
  const tagStyle = SESSION_TAG_STYLES[offering.tag];

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`rounded-[20px] text-left transition-shadow ${
        selected
          ? 'brand-gradient-bg p-px shadow-[0_0_15px_0_rgba(206,206,206,0.25)]'
          : 'bg-dash-calendar-bg'
      }`}
    >
      <div className={`flex flex-col gap-3 rounded-[19px] bg-dash-calendar-bg p-5`}>
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-outfit text-lg font-medium text-auth-text">{offering.title}</h3>
          <span className="flex shrink-0 items-center gap-1 rounded-md bg-dash-insight-tag-bg px-2.5 py-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] object-contain" aria-hidden />
            <span className="brand-gradient-text font-outfit text-sm">4.8</span>
          </span>
        </div>

        <span className={`inline-flex w-fit items-center justify-center rounded-md px-3 py-1 font-outfit text-xs ${tagStyle.bg} ${tagStyle.text}`}>
          {offering.tag}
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
          <p className="font-outfit text-lg text-white">Rs. {offering.price}</p>
        </div>
      </div>
    </button>
  );
}

function CalendarGrid({
  selectedDay,
  onSelectDay,
}: {
  selectedDay: number;
  onSelectDay: (day: number) => void;
}) {
  const cells = useMemo(() => buildCalendarCells(CALENDAR_YEAR, CALENDAR_MONTH, CALENDAR_DAYS_IN_MONTH), []);

  return (
    <div className="rounded-[20px] border-[0.67px] border-white/10 bg-dash-calendar-bg p-5 shadow-[0_20px_25px_-5px_rgba(0,0,0,0.1),0_8px_10px_-6px_rgba(0,0,0,0.1)]">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button type="button" className="flex h-5 w-5 items-center justify-center opacity-100 transition-opacity hover:opacity-80" aria-label="Previous month">
            <CalendarNavChevron direction="left" />
          </button>
          <button type="button" className="flex h-5 w-5 items-center justify-center opacity-100 transition-opacity hover:opacity-80" aria-label="Previous">
            <CalendarNavChevron direction="right" />
          </button>
        </div>
        <p className="font-outfit text-lg font-semibold text-white">{CALENDAR_MONTH_LABEL}</p>
        <div className="flex items-center gap-2">
          <button type="button" className="flex h-5 w-5 items-center justify-center opacity-100 transition-opacity hover:opacity-80" aria-label="Next month">
            <CalendarNavChevron direction="right" />
          </button>
          <button type="button" className="flex h-5 w-5 items-center justify-center opacity-100 transition-opacity hover:opacity-80" aria-label="Next year">
            <CalendarNavChevron direction="double-right" />
          </button>
        </div>
      </div>

      <div className="mb-2 grid grid-cols-7 place-items-center gap-y-1">
        {WEEKDAY_LABELS.map((label) => (
          <div key={label} className="flex h-8 items-center justify-center font-outfit text-[11px] font-medium uppercase tracking-wide text-dash-text-quiet">
            {label}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 place-items-center gap-y-1">
        {cells.map((cell, index) => {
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

          const selected = selectedDay === cell.day;
          const weekend = isWeekend(CALENDAR_YEAR, CALENDAR_MONTH, cell.day);

          return (
            <button
              key={`${cell.month}-${cell.day}`}
              type="button"
              onClick={() => onSelectDay(cell.day)}
              className={`flex h-9 w-9 items-center justify-center rounded-full font-outfit text-sm font-medium transition-colors hover:bg-dash-calendar-hover-bg ${
                selected ? 'brand-gradient-bg text-white' : weekend ? 'text-dash-tag-teal-text' : 'text-white'
              }`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function BookSessionPage() {
  const [selectedOfferingIndex, setSelectedOfferingIndex] = useState(0);
  const [selectedDay, setSelectedDay] = useState(12);
  const [selectedTime, setSelectedTime] = useState<(typeof TIME_SLOTS)[number]>('2:00 PM');
  const [expectations, setExpectations] = useState(
    'Transitioning from feature execution to strategic product leadership. Passionate about data driven decisions and user obsession.',
  );

  const selectedOffering = OFFERINGS[selectedOfferingIndex];
  const selectedDateLabel = formatSelectedDateLabel(selectedDay);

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
            <span>Book Session</span>
          </nav>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Select Offering</h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Select the session that best suits your needs</p>

            <div className="mt-6 flex flex-col gap-5">
              {OFFERINGS.map((offering, index) => (
                <OfferingCard
                  key={offering.title}
                  offering={offering}
                  selected={selectedOfferingIndex === index}
                  onSelect={() => setSelectedOfferingIndex(index)}
                />
              ))}
            </div>
          </section>

          <section className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Pick Date &amp; Time</h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Select the date and time that best suits you</p>

            <div className="mt-6">
              <CalendarGrid selectedDay={selectedDay} onSelectDay={setSelectedDay} />
            </div>

            <p className="mt-6 font-outfit text-lg text-auth-text">
              Time Slots available for <span className="font-medium">{selectedDateLabel}</span>
            </p>

            <div className="mt-3 rounded-[20px] bg-dash-calendar-bg px-6 py-5">
              <div className="flex flex-wrap items-center gap-3">
                {TIME_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedTime(slot)}
                    className={`flex h-8 w-[94px] items-center justify-center rounded-lg transition-colors ${
                      selectedTime === slot
                        ? 'border-[0.5px] border-brand-cyan bg-[rgba(11,61,74,0.25)]'
                        : 'border-0 bg-dash-insight-tag-bg hover:opacity-90'
                    }`}
                  >
                    <span className="brand-gradient-text font-outfit text-sm">{slot}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6">
              <label htmlFor="book-session-expectations" className="font-outfit text-sm font-semibold text-dash-label-text">
                Expectations (optional)
              </label>
              <textarea
                id="book-session-expectations"
                value={expectations}
                onChange={(event) => setExpectations(event.target.value)}
                placeholder="Share what you hope to get out of this session..."
                className="mt-3 h-[137px] w-full resize-none rounded-xl bg-auth-input px-4 py-3 font-outfit text-[16px] text-auth-placeholder outline-none placeholder:text-auth-placeholder/60"
              />
            </div>

            <div className="mt-6 h-px w-full bg-dash-card-divider" aria-hidden />

            <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-outfit text-sm text-auth-text">Price</p>
                <p className="mt-1 font-outfit text-2xl text-white">Rs. {selectedOffering.price}</p>
              </div>
              <Link
                href="/book-session-payment"
                className="group flex h-[44px] items-center justify-center rounded-[10px] bg-auth-btn px-6 font-outfit text-sm text-white transition-colors duration-200 hover:bg-white"
              >
                <span className="transition-colors duration-200 group-hover:text-dash-tab-active-text">
                  Proceed to Payment
                </span>
              </Link>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
