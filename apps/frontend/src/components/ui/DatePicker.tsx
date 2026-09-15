'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { buildCalendarCells } from '@/lib/calendar-grid';

const WEEKDAY_LABELS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;
const MONTH_LABELS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

function CalendarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function ChevronIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg width="7" height="12" viewBox="0 0 7 12" fill="none" aria-hidden>
      <path
        d={direction === 'left' ? 'M5.5 1.5L1.5 6L5.5 10.5' : 'M1.5 1.5L5.5 6L1.5 10.5'}
        stroke="currentColor"
        strokeWidth="1.67"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 'YYYY-MM-DD' -> {y, m (0-indexed), d}, or null if not a valid parseable date. */
function parseDateKey(v: string | undefined): { y: number; m: number; d: number } | null {
  if (!v) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  const probe = new Date(y, m, d);
  if (probe.getFullYear() !== y || probe.getMonth() !== m || probe.getDate() !== d) return null;
  return { y, m, d };
}

function dateKey(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function formatDisplay(v: string): string {
  const parsed = parseDateKey(v);
  if (!parsed) return '';
  return `${parsed.d} ${MONTH_LABELS[parsed.m]} ${parsed.y}`;
}

export interface DatePickerProps {
  id?: string;
  /** 'YYYY-MM-DD', or '' for no selection. */
  value: string;
  onChange: (value: string) => void;
  /** 'YYYY-MM-DD' — days before this are not selectable. */
  min?: string;
  /** 'YYYY-MM-DD' — days after this are not selectable. */
  max?: string;
  placeholder?: string;
  /** Applied to the trigger button, so it visually matches whichever form
   * it's embedded in (each caller already has its own input styling). */
  triggerClassName: string;
  triggerStyle?: CSSProperties;
  hasError?: boolean;
  /** Fires once when the picker is first opened — the closest equivalent to
   * a plain input's onBlur for "the user has now interacted with this field",
   * since there's no native blur event on a button-triggered popover. */
  onTouched?: () => void;
}

/**
 * Custom Day/Month/Year date picker — built to replace native
 * `<input type="date">` for date-of-birth-style fields, where jumping to a
 * year decades back matters and Safari's native calendar widget has no
 * year/month jump at all (arrows-only, one month per click; see D167). Fully
 * custom rendering means identical behavior on every browser, not just a
 * Safari patch. The popover itself uses the app's shared dash-panel tokens
 * so it looks the same everywhere it's embedded, regardless of which form's
 * own (often bespoke) input styling the trigger is matching.
 */
export function DatePicker({
  id,
  value,
  onChange,
  min,
  max,
  placeholder = 'Select date',
  triggerClassName,
  triggerStyle,
  hasError,
  onTouched,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const parsedValue = parseDateKey(value);
  const parsedMin = parseDateKey(min);
  const parsedMax = parseDateKey(max);
  const today = new Date();

  const [viewYear, setViewYear] = useState(
    parsedValue?.y ?? parsedMax?.y ?? today.getFullYear(),
  );
  const [viewMonth, setViewMonth] = useState(
    parsedValue?.m ?? parsedMax?.m ?? today.getMonth(),
  );

  // Re-sync the open view to the real value whenever it changes externally
  // (e.g. a parent resetting the form) — but only while closed, so the view
  // doesn't jump out from under someone mid-navigation.
  useEffect(() => {
    if (open) return;
    if (parsedValue) {
      setViewYear(parsedValue.y);
      setViewMonth(parsedValue.m);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const minYear = parsedMin?.y ?? today.getFullYear() - 100;
  const maxYear = parsedMax?.y ?? today.getFullYear();
  const years: number[] = [];
  for (let y = maxYear; y >= minYear; y -= 1) years.push(y);

  const cells = buildCalendarCells(viewYear, viewMonth);

  function cellDate(cell: { day: number; month: 'prev' | 'current' | 'next' }): Date {
    const monthOffset = cell.month === 'prev' ? -1 : cell.month === 'next' ? 1 : 0;
    return new Date(viewYear, viewMonth + monthOffset, cell.day);
  }

  function isOutOfRange(d: Date): boolean {
    if (parsedMin && d < new Date(parsedMin.y, parsedMin.m, parsedMin.d)) return true;
    if (parsedMax && d > new Date(parsedMax.y, parsedMax.m, parsedMax.d)) return true;
    return false;
  }

  function handleOpen() {
    // Side effect lives in the event handler itself, not inside the setOpen
    // updater — an updater must stay pure, and calling a parent's setState
    // from inside one (even conditionally) trips React's
    // "Cannot update a component while rendering a different component"
    // guard, since updaters can run during render.
    if (!open) onTouched?.();
    setOpen((prev) => !prev);
  }

  function selectDay(day: number) {
    onChange(dateKey(viewYear, viewMonth, day));
    setOpen(false);
  }

  function shiftMonth(delta: number) {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 0) { m = 11; y -= 1; }
    if (m > 11) { m = 0; y += 1; }
    setViewYear(y);
    setViewMonth(m);
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        id={id}
        onClick={handleOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`flex items-center justify-between gap-2 text-left ${triggerClassName} ${hasError ? 'border-red-500' : ''}`}
        style={triggerStyle}
      >
        <span className={value ? '' : 'opacity-60'}>{value ? formatDisplay(value) : placeholder}</span>
        <CalendarIcon />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose a date"
          className="absolute z-30 mt-2 w-[300px] max-w-[90vw] rounded-2xl border border-dash-panel-border bg-dash-panel-bg p-4 shadow-[0px_8px_24px_0px_rgba(0,0,0,0.35)]"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-dash-text-quiet transition-colors hover:bg-white/5 hover:text-auth-text"
            >
              <ChevronIcon direction="left" />
            </button>
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                aria-label="Month"
                className="min-w-0 flex-1 rounded-lg border border-dash-card-divider bg-dash-calendar-bg px-2 py-1.5 font-outfit text-[13px] text-auth-text outline-none"
              >
                {MONTH_LABELS.map((label, i) => (
                  <option key={label} value={i}>{label}</option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                aria-label="Year"
                className="w-[90px] shrink-0 rounded-lg border border-dash-card-divider bg-dash-calendar-bg px-2 py-1.5 font-outfit text-[13px] text-auth-text outline-none"
              >
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-dash-text-quiet transition-colors hover:bg-white/5 hover:text-auth-text"
            >
              <ChevronIcon direction="right" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-7 gap-y-1 text-center">
            {WEEKDAY_LABELS.map((w) => (
              <span key={w} className="font-outfit text-[11px] font-medium text-dash-text-quiet">{w}</span>
            ))}
            {cells.map((cell, i) => {
              const d = cellDate(cell);
              const disabled = cell.month !== 'current' || isOutOfRange(d);
              const selected =
                cell.month === 'current' &&
                !!parsedValue &&
                parsedValue.y === viewYear &&
                parsedValue.m === viewMonth &&
                parsedValue.d === cell.day;
              return (
                <button
                  key={i}
                  type="button"
                  disabled={disabled}
                  onClick={() => selectDay(cell.day)}
                  className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full font-outfit text-[13px] transition-colors ${
                    selected
                      ? 'bg-brand-green font-semibold text-black'
                      : disabled
                        ? 'cursor-not-allowed text-dash-card-divider'
                        : 'text-auth-text hover:bg-white/10'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
