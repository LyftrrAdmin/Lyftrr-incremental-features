'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchLifterAvailability, type LifterAvailability } from '@/lib/connect';
import { localDateKey, formatTimeLabel, chipsForDay } from '@/lib/slot-picker';
import { buildCalendarCells } from '@/lib/calendar-grid';

const WEEKDAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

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

/**
 * Real availability-backed date/time picker, shared by the reschedule modal
 * (SessionCancelModals.tsx) and the Lifter's "Suggest Alternative" panel
 * (dashboard-lifter/session-requests) — same slot-computation logic as the
 * booking calendar (book-session), just laid out for a smaller container.
 */
export function RescheduleSlotPicker({
  lifterId,
  durationMinutes,
  excludeSessionId,
  selectedStart,
  onSelectStart,
}: {
  lifterId: string;
  durationMinutes: number;
  excludeSessionId: string;
  selectedStart: Date | null;
  onSelectStart: (start: Date) => void;
}) {
  const [monthDate, setMonthDate] = useState(() => new Date());
  const [availability, setAvailability] = useState<LifterAvailability | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const loadAvailability = useCallback(
    async (signal?: AbortSignal) => {
      const from = localDateKey(monthDate.getTime() < Date.now() ? new Date() : monthDate);
      const to = localDateKey(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0));
      if (from > to) {
        setAvailability(null);
        return;
      }
      setLoading(true);
      try {
        const a = await fetchLifterAvailability(lifterId, { from, to, excludeSessionId }, signal);
        if (!signal?.aborted) setAvailability(a);
      } catch {
        if (!signal?.aborted) setAvailability(null);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [lifterId, excludeSessionId, monthDate],
  );

  useEffect(() => {
    const ac = new AbortController();
    void loadAvailability(ac.signal);
    return () => ac.abort();
  }, [loadAvailability]);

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
    const set = new Set<string>();
    for (const [key, slots] of slotsByDate) {
      if (chipsForDay(slots, durationMinutes).length > 0) set.add(key);
    }
    return set;
  }, [slotsByDate, durationMinutes]);

  useEffect(() => {
    if (selectedDateKey && bookableDates.has(selectedDateKey)) return;
    const first = [...bookableDates].sort()[0] ?? null;
    setSelectedDateKey(first);
  }, [bookableDates, selectedDateKey]);

  const timeChips = useMemo(() => {
    if (!selectedDateKey) return [];
    return chipsForDay(slotsByDate.get(selectedDateKey) ?? [], durationMinutes);
  }, [slotsByDate, selectedDateKey, durationMinutes]);

  const monthLabel = monthDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const calendarCells = useMemo(() => buildCalendarCells(monthDate.getFullYear(), monthDate.getMonth()), [monthDate]);
  const isCurrentMonth =
    monthDate.getFullYear() === new Date().getFullYear() && monthDate.getMonth() === new Date().getMonth();

  const changeMonth = (delta: number) => {
    setMonthDate((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
    setSelectedDateKey(null);
  };

  const selectedDateLabel = selectedDateKey
    ? new Date(`${selectedDateKey}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })
    : null;

  return (
    <div>
      <div className="rounded-[16px] border-[0.67px] border-white/10 bg-dash-calendar-bg p-4 shadow-[0_20px_25px_-5px_rgba(0,0,0,0.1),0_8px_10px_-6px_rgba(0,0,0,0.1)]">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            disabled={isCurrentMonth}
            className="flex h-5 w-5 items-center justify-center transition-opacity hover:opacity-80 disabled:opacity-30"
            aria-label="Previous month"
          >
            <CalendarNavChevron direction="left" />
          </button>
          <p className="font-outfit text-sm font-semibold text-white">{monthLabel}</p>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            className="flex h-5 w-5 items-center justify-center transition-opacity hover:opacity-80"
            aria-label="Next month"
          >
            <CalendarNavChevron direction="right" />
          </button>
        </div>

        <div className="mb-1 grid grid-cols-7 place-items-center gap-y-1">
          {WEEKDAY_LABELS.map((label) => (
            <div key={label} className="flex h-6 items-center justify-center font-outfit text-[10px] font-medium uppercase tracking-wide text-dash-text-quiet">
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
                  className="flex h-8 w-8 cursor-default items-center justify-center rounded-full font-outfit text-xs font-medium text-dash-calendar-muted"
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
                onClick={() => setSelectedDateKey(key)}
                disabled={!bookable}
                className={`flex h-8 w-8 items-center justify-center rounded-full font-outfit text-xs font-medium transition-colors ${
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

      {loading ? (
        <p className="mt-4 font-outfit text-sm text-dash-text-quiet">Checking availability…</p>
      ) : bookableDates.size === 0 ? (
        <p className="mt-4 font-outfit text-sm text-dash-text-quiet">No open slots this month — try the next month.</p>
      ) : (
        <>
          <p className="mt-4 font-outfit text-sm text-auth-text">
            Slots for <span className="font-medium">{selectedDateLabel}</span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {timeChips.map((start) => {
              const active = selectedStart?.getTime() === start.getTime();
              return (
                <button
                  key={start.toISOString()}
                  type="button"
                  onClick={() => onSelectStart(start)}
                  className={`flex h-8 min-w-[88px] items-center justify-center rounded-lg px-2 transition-colors ${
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
        </>
      )}
    </div>
  );
}
