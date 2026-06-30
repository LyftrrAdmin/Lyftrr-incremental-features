import { describe, it, expect } from 'vitest';
import {
  timeToMinutes,
  minutesToTime,
  normalizeTime,
  weekdayName,
  mergeIntervals,
  subtractIntervals,
  enumerateDates,
  computeOpenSlots,
  zonedDateAndMinutes,
  zonedToUtc,
} from '../../services/availability.service';

const IST = 'Asia/Kolkata'; // fixed +05:30, no DST — exact, readable instants

describe('time helpers', () => {
  it('converts HH:MM and HH:MM:SS to minutes', () => {
    expect(timeToMinutes('00:00')).toBe(0);
    expect(timeToMinutes('09:30')).toBe(570);
    expect(timeToMinutes('17:00:00')).toBe(1020);
  });

  it('converts minutes back to HH:MM', () => {
    expect(minutesToTime(0)).toBe('00:00');
    expect(minutesToTime(570)).toBe('09:30');
    expect(minutesToTime(1020)).toBe('17:00');
  });

  it('normalizes pg time to HH:MM', () => {
    expect(normalizeTime('18:00:00')).toBe('18:00');
  });
});

describe('weekdayName', () => {
  it('maps dates to Monday-first day names (UTC, no drift)', () => {
    expect(weekdayName('2026-06-22')).toBe('monday');
    expect(weekdayName('2026-06-24')).toBe('wednesday');
    expect(weekdayName('2026-06-28')).toBe('sunday');
  });
});

describe('interval algebra', () => {
  it('merges overlapping and adjacent intervals', () => {
    expect(mergeIntervals([{ start: 0, end: 60 }, { start: 60, end: 120 }, { start: 200, end: 260 }]))
      .toEqual([{ start: 0, end: 120 }, { start: 200, end: 260 }]);
  });

  it('subtracts a cut splitting an interval into two', () => {
    expect(subtractIntervals([{ start: 540, end: 1020 }], [{ start: 720, end: 780 }]))
      .toEqual([{ start: 540, end: 720 }, { start: 780, end: 1020 }]);
  });

  it('subtracts fully-covering cut to empty', () => {
    expect(subtractIntervals([{ start: 540, end: 600 }], [{ start: 500, end: 700 }])).toEqual([]);
  });
});

describe('enumerateDates', () => {
  it('is inclusive of both ends', () => {
    expect(enumerateDates('2026-06-22', '2026-06-24')).toEqual(['2026-06-22', '2026-06-23', '2026-06-24']);
  });
});

describe('zonedToUtc / zonedDateAndMinutes', () => {
  it('projects a lifter wall-clock to the correct UTC instant (IST +05:30)', () => {
    // 09:00 IST = 03:30 UTC, 17:00 IST = 11:30 UTC.
    expect(zonedToUtc('2026-06-22', 540, IST).toISOString()).toBe('2026-06-22T03:30:00.000Z');
    expect(zonedToUtc('2026-06-22', 1020, IST).toISOString()).toBe('2026-06-22T11:30:00.000Z');
  });

  it('round-trips an instant back to lifter-local date + minutes', () => {
    const utc = new Date('2026-06-22T03:30:00.000Z');
    expect(zonedDateAndMinutes(utc, IST)).toEqual({ date: '2026-06-22', minutes: 540 });
  });

  it('handles a wall-clock that crosses the UTC date boundary', () => {
    // 02:00 IST on the 22nd is 20:30 UTC on the 21st.
    expect(zonedToUtc('2026-06-22', 120, IST).toISOString()).toBe('2026-06-21T20:30:00.000Z');
    expect(zonedDateAndMinutes(new Date('2026-06-21T20:30:00.000Z'), IST))
      .toEqual({ date: '2026-06-22', minutes: 120 });
  });

  it('respects DST for a zone that observes it (America/New_York)', () => {
    const NY = 'America/New_York';
    // 09:00 in summer = EDT (UTC-4) → 13:00 UTC; in winter = EST (UTC-5) → 14:00 UTC.
    expect(zonedToUtc('2026-06-22', 540, NY).toISOString()).toBe('2026-06-22T13:00:00.000Z');
    expect(zonedToUtc('2026-01-15', 540, NY).toISOString()).toBe('2026-01-15T14:00:00.000Z');
  });
});

describe('computeOpenSlots', () => {
  const windowsByDay = { monday: [{ start: 540, end: 1020 }] }; // Mon 09:00–17:00 (lifter-local)

  it('returns the full window as UTC instants when nothing is blocked or booked', () => {
    const slots = computeOpenSlots({
      dates: ['2026-06-22'], // Monday
      windowsByDay,
      exceptionsByDate: {},
      bookedByDate: {},
      timeZone: IST,
    });
    expect(slots).toEqual([
      { date: '2026-06-22', start_utc: '2026-06-22T03:30:00.000Z', end_utc: '2026-06-22T11:30:00.000Z' },
    ]);
  });

  it('returns nothing for a day with no window', () => {
    const slots = computeOpenSlots({
      dates: ['2026-06-23'], // Tuesday — no window
      windowsByDay,
      exceptionsByDate: {},
      bookedByDate: {},
      timeZone: IST,
    });
    expect(slots).toEqual([]);
  });

  it('excludes a full-day blackout', () => {
    const slots = computeOpenSlots({
      dates: ['2026-06-22'],
      windowsByDay,
      exceptionsByDate: {
        '2026-06-22': { fullDayBlackout: true, blackoutIntervals: [], extraIntervals: [] },
      },
      bookedByDate: {},
      timeZone: IST,
    });
    expect(slots).toEqual([]);
  });

  it('carves a booked session out of the window', () => {
    const slots = computeOpenSlots({
      dates: ['2026-06-22'],
      windowsByDay,
      exceptionsByDate: {},
      bookedByDate: { '2026-06-22': [{ start: 600, end: 660 }] }, // 10:00–11:00 booked (local)
      timeZone: IST,
    });
    expect(slots).toEqual([
      { date: '2026-06-22', start_utc: '2026-06-22T03:30:00.000Z', end_utc: '2026-06-22T04:30:00.000Z' }, // 09–10 IST
      { date: '2026-06-22', start_utc: '2026-06-22T05:30:00.000Z', end_utc: '2026-06-22T11:30:00.000Z' }, // 11–17 IST
    ]);
  });

  it('subtracts a partial blackout window', () => {
    const slots = computeOpenSlots({
      dates: ['2026-06-22'],
      windowsByDay,
      exceptionsByDate: {
        '2026-06-22': { fullDayBlackout: false, blackoutIntervals: [{ start: 540, end: 720 }], extraIntervals: [] },
      },
      bookedByDate: {},
      timeZone: IST,
    });
    // 12:00–17:00 IST = 06:30–11:30 UTC
    expect(slots).toEqual([
      { date: '2026-06-22', start_utc: '2026-06-22T06:30:00.000Z', end_utc: '2026-06-22T11:30:00.000Z' },
    ]);
  });
});
