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
} from '../../services/availability.service';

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

describe('computeOpenSlots', () => {
  const windowsByDay = { monday: [{ start: 540, end: 1020 }] }; // Mon 09:00–17:00

  it('returns the full window when nothing is blocked or booked', () => {
    const slots = computeOpenSlots({
      dates: ['2026-06-22'], // Monday
      windowsByDay,
      exceptionsByDate: {},
      bookedByDate: {},
    });
    expect(slots).toEqual([{ date: '2026-06-22', start_time: '09:00', end_time: '17:00' }]);
  });

  it('returns nothing for a day with no window', () => {
    const slots = computeOpenSlots({
      dates: ['2026-06-23'], // Tuesday — no window
      windowsByDay,
      exceptionsByDate: {},
      bookedByDate: {},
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
    });
    expect(slots).toEqual([]);
  });

  it('carves a booked session out of the window', () => {
    const slots = computeOpenSlots({
      dates: ['2026-06-22'],
      windowsByDay,
      exceptionsByDate: {},
      bookedByDate: { '2026-06-22': [{ start: 600, end: 660 }] }, // 10:00–11:00 booked
    });
    expect(slots).toEqual([
      { date: '2026-06-22', start_time: '09:00', end_time: '10:00' },
      { date: '2026-06-22', start_time: '11:00', end_time: '17:00' },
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
    });
    expect(slots).toEqual([{ date: '2026-06-22', start_time: '12:00', end_time: '17:00' }]);
  });
});
