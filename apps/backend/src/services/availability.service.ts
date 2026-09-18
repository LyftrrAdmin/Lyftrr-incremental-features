import { and, eq, gte, inArray, lt, ne } from 'drizzle-orm';
import type { DrizzleDB } from '../db';
import { getDb } from '../db';
import {
  availabilityWindows,
  availabilityExceptions,
  sessions,
  userSettings,
} from '../db/schema';
import { DEFAULT_NOTIFICATION_PREFS } from './user-settings.service';
import type {
  AvailabilityResponse,
  AvailabilityWindowInput,
  AvailabilityExceptionInput,
  OpenSlot,
} from '../contracts/availability';
import { DAYS_OF_WEEK } from '../contracts/availability';

// Sessions whose scheduled time is reserved and must be subtracted from open slots.
// PENDING_RESCHEDULE_CONFIRMATION is included — the original scheduled_at slot stays
// held while a proposed reschedule awaits the Riser's decision (matches the
// sessions table's own partial unique index for the same reasoning).
const ACTIVE_SESSION_STATUSES = ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RESCHEDULE_CONFIRMATION'] as const;
const DEFAULT_RANGE_DAYS = 28;
const MAX_RANGE_DAYS = 90;
// sessions.duration_minutes is captured on the row at booking time — this
// only matters for a session booked before that column existed whose
// offering has since been deleted too (genuinely rare, hence the loud log
// at each use site below rather than a routine silent default).
const FALLBACK_SESSION_MINUTES = 60;

type WriteDb = Pick<DrizzleDB, 'insert' | 'delete' | 'select'>;

// ─── Pure time helpers (exported for testing) ─────────────────────────────────

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':');
  return Number(h) * 60 + Number(m);
}

/** Normalise a pg `time` value ("HH:MM:SS") to "HH:MM". */
export function normalizeTime(t: string): string {
  return t.slice(0, 5);
}

/** YYYY-MM-DD → day-of-week name, computed in UTC to avoid timezone drift. */
export function weekdayName(dateStr: string): (typeof DAYS_OF_WEEK)[number] {
  const d = new Date(`${dateStr}T00:00:00Z`);
  // getUTCDay: 0 = Sunday … 6 = Saturday → reindex to Monday-first DAYS_OF_WEEK.
  const idx = (d.getUTCDay() + 6) % 7;
  return DAYS_OF_WEEK[idx];
}

// ─── Timezone bridges (exported for testing) ──────────────────────────────────
// Availability windows are recurring wall-clock config in the lifter's timezone;
// sessions are true UTC instants. These two helpers are the ONLY places the two
// representations meet — everything else stays on absolute instants.

/** A UTC instant → its wall-clock calendar date + minute-of-day in `timeZone`. */
export function zonedDateAndMinutes(utc: Date, timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
    .formatToParts(utc)
    .reduce<Record<string, string>>((acc, p) => ((acc[p.type] = p.value), acc), {});
  // Intl can render midnight as hour "24"; normalise to 0 (the date is already correct).
  const hh = parts.hour === '24' ? 0 : Number(parts.hour);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: hh * 60 + Number(parts.minute) };
}

/** A wall-clock (YYYY-MM-DD + minute-of-day) interpreted in `timeZone` → the true UTC instant. */
export function zonedToUtc(date: string, minutes: number, timeZone: string): Date {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  // Treat the wall-clock as if it were UTC, measure how far that lands from the target
  // wall-clock once the zone's offset is applied, then correct by exactly that delta.
  const guess = new Date(`${date}T${hh}:${mm}:00Z`);
  const seen = zonedDateAndMinutes(guess, timeZone);
  const seenAbs = Date.parse(`${seen.date}T00:00:00Z`) / 60_000 + seen.minutes;
  const wantAbs = Date.parse(`${date}T00:00:00Z`) / 60_000 + minutes;
  return new Date(guess.getTime() - (seenAbs - wantAbs) * 60_000);
}

export interface Interval { start: number; end: number }

/** Merge overlapping/adjacent intervals into a sorted, disjoint set. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const cur of sorted) {
    const last = out[out.length - 1];
    if (last && cur.start <= last.end) {
      last.end = Math.max(last.end, cur.end);
    } else {
      out.push({ ...cur });
    }
  }
  return out;
}

/** Subtract every cut interval from each base interval; returns the remaining gaps. */
export function subtractIntervals(base: Interval[], cuts: Interval[]): Interval[] {
  const merged = mergeIntervals(cuts);
  let result = base.map((b) => ({ ...b }));
  for (const cut of merged) {
    const next: Interval[] = [];
    for (const b of result) {
      if (cut.end <= b.start || cut.start >= b.end) {
        next.push(b);
        continue;
      }
      if (cut.start > b.start) next.push({ start: b.start, end: cut.start });
      if (cut.end < b.end)     next.push({ start: cut.end, end: b.end });
    }
    result = next;
  }
  return result;
}

export interface DateException {
  fullDayBlackout: boolean;
  blackoutIntervals: Interval[];
  extraIntervals: Interval[];
}

export interface ComputeOpenSlotsArgs {
  dates: string[];
  windowsByDay: Partial<Record<(typeof DAYS_OF_WEEK)[number], Interval[]>>;
  exceptionsByDate: Record<string, DateException>;
  bookedByDate: Record<string, Interval[]>;
  // Lifter timezone the wall-clock intervals are expressed in; used to emit UTC instants.
  timeZone: string;
}

/** The heart of P4-BE-04: windows − blackouts − booked, plus extras, per date. */
export function computeOpenSlots(args: ComputeOpenSlotsArgs): OpenSlot[] {
  const { dates, windowsByDay, exceptionsByDate, bookedByDate, timeZone } = args;
  const slots: OpenSlot[] = [];

  for (const date of dates) {
    const exc = exceptionsByDate[date];
    if (exc?.fullDayBlackout) continue;

    const base = windowsByDay[weekdayName(date)] ?? [];
    let intervals = mergeIntervals([...base, ...(exc?.extraIntervals ?? [])]);

    if (exc?.blackoutIntervals.length) {
      intervals = subtractIntervals(intervals, exc.blackoutIntervals);
    }
    const booked = bookedByDate[date];
    if (booked?.length) {
      intervals = subtractIntervals(intervals, booked);
    }

    for (const iv of intervals) {
      if (iv.end > iv.start) {
        slots.push({
          date,
          start_utc: zonedToUtc(date, iv.start, timeZone).toISOString(),
          end_utc:   zonedToUtc(date, iv.end, timeZone).toISOString(),
        });
      }
    }
  }
  return slots;
}

// ─── Date-range helpers ───────────────────────────────────────────────────────

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Inclusive list of YYYY-MM-DD between from and to (both inclusive). */
export function enumerateDates(from: string, to: string): string[] {
  const out: string[] = [];
  const cur = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cur <= end) {
    out.push(toDateStr(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function resolveRange(from?: string, to?: string): { from: string; to: string } {
  const start = from ?? toDateStr(new Date());
  let endDate: Date;
  if (to) {
    endDate = new Date(`${to}T00:00:00Z`);
  } else {
    endDate = new Date(`${start}T00:00:00Z`);
    endDate.setUTCDate(endDate.getUTCDate() + DEFAULT_RANGE_DAYS - 1);
  }
  // Clamp to MAX_RANGE_DAYS to bound the per-date computation.
  const startDate = new Date(`${start}T00:00:00Z`);
  const maxEnd = new Date(startDate);
  maxEnd.setUTCDate(maxEnd.getUTCDate() + MAX_RANGE_DAYS - 1);
  if (endDate > maxEnd) endDate = maxEnd;
  return { from: start, to: toDateStr(endDate) };
}

// ─── Reads ────────────────────────────────────────────────────────────────────

/**
 * Full availability for a Lifter over a date range: recurring windows, one-off
 * exceptions, and the computed open slots (windows − blackouts − booked sessions).
 * Returns null if the Lifter has no user_settings row (treated as not-yet-set-up).
 */
export async function getAvailability(
  lifterId: string,
  range: { from?: string; to?: string; excludeSessionId?: string } = {},
): Promise<AvailabilityResponse | null> {
  const db = getDb();
  const { from, to } = resolveRange(range.from, range.to);

  const [settings] = await db
    .select({ timezone: userSettings.timezone, maxPerWeek: userSettings.max_sessions_per_week })
    .from(userSettings)
    .where(eq(userSettings.user_id, lifterId))
    .limit(1);

  const timeZone = settings?.timezone ?? 'Asia/Kolkata';

  const windowRows = await db
    .select()
    .from(availabilityWindows)
    .where(eq(availabilityWindows.lifter_id, lifterId));

  const exceptionRows = await db
    .select()
    .from(availabilityExceptions)
    .where(eq(availabilityExceptions.lifter_id, lifterId));

  // Booked sessions in range (active statuses only), with offering duration.
  // Pad ±1 day on the UTC fetch window: sessions are bucketed by lifter-LOCAL date
  // (below), which can fall outside the UTC day bounds by up to the zone offset.
  // Local-date bucketing then discards anything that lands outside [from, to].
  const rangeStart = new Date(`${from}T00:00:00Z`);
  rangeStart.setUTCDate(rangeStart.getUTCDate() - 1);
  const rangeEndExclusive = new Date(`${to}T00:00:00Z`);
  rangeEndExclusive.setUTCDate(rangeEndExclusive.getUTCDate() + 2);

  const bookedRows = await db
    .select({
      id:          sessions.id,
      scheduledAt: sessions.scheduled_at,
      // The session's own real column (set at booking time) — not the
      // offering's current duration, which can drift or vanish (offering
      // edited or deleted) after the session was booked. Reading it directly
      // also means no join is needed here at all.
      duration:    sessions.duration_minutes,
    })
    .from(sessions)
    .where(
      and(
        eq(sessions.lifter_id, lifterId),
        inArray(sessions.status, [...ACTIVE_SESSION_STATUSES]),
        gte(sessions.scheduled_at, rangeStart),
        lt(sessions.scheduled_at, rangeEndExclusive),
        // Reschedule excludes the session being moved so its own slot stays open.
        range.excludeSessionId ? ne(sessions.id, range.excludeSessionId) : undefined,
      ),
    );

  // Build the inputs for computeOpenSlots.
  const windowsByDay: Partial<Record<(typeof DAYS_OF_WEEK)[number], Interval[]>> = {};
  for (const w of windowRows) {
    (windowsByDay[w.day_of_week] ??= []).push({
      start: timeToMinutes(w.start_time),
      end:   timeToMinutes(w.end_time),
    });
  }

  const exceptionsByDate: Record<string, DateException> = {};
  for (const e of exceptionRows) {
    const entry = (exceptionsByDate[e.date] ??= {
      fullDayBlackout: false, blackoutIntervals: [], extraIntervals: [],
    });
    const hasRange = e.start_time !== null && e.end_time !== null;
    if (e.type === 'blackout') {
      if (!hasRange) entry.fullDayBlackout = true;
      else entry.blackoutIntervals.push({ start: timeToMinutes(e.start_time!), end: timeToMinutes(e.end_time!) });
    } else if (hasRange) {
      entry.extraIntervals.push({ start: timeToMinutes(e.start_time!), end: timeToMinutes(e.end_time!) });
    }
  }

  const bookedByDate: Record<string, Interval[]> = {};
  for (const b of bookedRows) {
    if (!b.scheduledAt) continue;
    // Bucket the UTC instant by the lifter's local date/minute-of-day so it lines up
    // with the wall-clock availability windows.
    const { date, minutes } = zonedDateAndMinutes(b.scheduledAt, timeZone);
    if (b.duration === null) {
      console.warn('[availability.service] booked session has no recorded duration — guessing default, may under-block the calendar', {
        sessionId: b.id,
      });
    }
    const dur = b.duration ?? FALLBACK_SESSION_MINUTES;
    (bookedByDate[date] ??= []).push({ start: minutes, end: minutes + dur });
  }

  const open_slots = computeOpenSlots({
    dates: enumerateDates(from, to),
    windowsByDay,
    exceptionsByDate,
    bookedByDate,
    timeZone,
  });

  return {
    timezone:              timeZone,
    max_sessions_per_week: settings?.maxPerWeek ?? 2,
    windows: windowRows.map((w) => ({
      id:          w.id,
      day_of_week: w.day_of_week,
      start_time:  normalizeTime(w.start_time),
      end_time:    normalizeTime(w.end_time),
    })),
    exceptions: exceptionRows.map((e) => ({
      id:         e.id,
      date:       e.date,
      type:       e.type,
      start_time: e.start_time ? normalizeTime(e.start_time) : null,
      end_time:   e.end_time ? normalizeTime(e.end_time) : null,
    })),
    open_slots,
  };
}

// ─── Writes ─────────────────────────────────────────────────────────────────

export interface AvailabilityConflict {
  session_id: string;
  scheduled_at: string;
  topic: string;
}

export class AvailabilityConflictError extends Error {
  constructor(public conflicts: AvailabilityConflict[]) {
    super('availability_conflict');
  }
}

function isIntervalCovered(iv: Interval, cover: Interval[]): boolean {
  return cover.some((c) => iv.start >= c.start && iv.end <= c.end);
}

/**
 * Finds any ACTIVE (still-reserved) session whose slot would fall outside the
 * *proposed* windows/exceptions — i.e. writing this input would silently strand
 * a confirmed booking with no matching availability. Read-only; saveAvailability
 * calls this before writing anything and blocks the write (409) if non-empty.
 */
async function findAvailabilityConflicts(
  lifterId: string,
  input: { windows: AvailabilityWindowInput[]; exceptions: AvailabilityExceptionInput[] },
): Promise<AvailabilityConflict[]> {
  const db = getDb();
  const [settings] = await db
    .select({ timezone: userSettings.timezone })
    .from(userSettings)
    .where(eq(userSettings.user_id, lifterId))
    .limit(1);
  const timeZone = settings?.timezone ?? 'Asia/Kolkata';

  const bookedRows = await db
    .select({
      id: sessions.id,
      topic: sessions.topic,
      scheduledAt: sessions.scheduled_at,
      // The session's own real column (set at booking time), not the
      // offering's current duration — see the identical fix in getAvailability
      // above.
      duration: sessions.duration_minutes,
    })
    .from(sessions)
    .where(
      and(
        eq(sessions.lifter_id, lifterId),
        inArray(sessions.status, [...ACTIVE_SESSION_STATUSES]),
        gte(sessions.scheduled_at, new Date()),
      ),
    );
  if (bookedRows.length === 0) return [];

  const windowsByDay: Partial<Record<(typeof DAYS_OF_WEEK)[number], Interval[]>> = {};
  for (const w of input.windows) {
    (windowsByDay[w.day_of_week] ??= []).push({
      start: timeToMinutes(w.start_time),
      end: timeToMinutes(w.end_time),
    });
  }
  const exceptionsByDate: Record<string, DateException> = {};
  for (const e of input.exceptions) {
    const entry = (exceptionsByDate[e.date] ??= {
      fullDayBlackout: false, blackoutIntervals: [], extraIntervals: [],
    });
    const hasRange = e.start_time != null && e.end_time != null;
    if (e.type === 'blackout') {
      if (!hasRange) entry.fullDayBlackout = true;
      else entry.blackoutIntervals.push({ start: timeToMinutes(e.start_time!), end: timeToMinutes(e.end_time!) });
    } else if (hasRange) {
      entry.extraIntervals.push({ start: timeToMinutes(e.start_time!), end: timeToMinutes(e.end_time!) });
    }
  }

  const conflicts: AvailabilityConflict[] = [];
  for (const row of bookedRows) {
    if (!row.scheduledAt) continue;
    const { date, minutes } = zonedDateAndMinutes(row.scheduledAt, timeZone);
    if (row.duration === null) {
      console.warn('[availability.service] booked session has no recorded duration — guessing default, may miss a real conflict', {
        sessionId: row.id,
      });
    }
    const dur = row.duration ?? FALLBACK_SESSION_MINUTES;
    const sessionInterval: Interval = { start: minutes, end: minutes + dur };

    const exc = exceptionsByDate[date];
    let covered = false;
    if (!exc?.fullDayBlackout) {
      let intervals = mergeIntervals([...(windowsByDay[weekdayName(date)] ?? []), ...(exc?.extraIntervals ?? [])]);
      if (exc?.blackoutIntervals.length) intervals = subtractIntervals(intervals, exc.blackoutIntervals);
      covered = isIntervalCovered(sessionInterval, intervals);
    }

    if (!covered) {
      conflicts.push({
        session_id: row.id,
        scheduled_at: row.scheduledAt.toISOString(),
        topic: row.topic,
      });
    }
  }
  return conflicts;
}

/**
 * Full declarative replace of a Lifter's recurring windows and exceptions.
 * Blocks (throws AvailabilityConflictError, no write happens) if the new input
 * would strand any already-confirmed session outside the new availability.
 */
export async function saveAvailability(
  lifterId: string,
  input: { windows: AvailabilityWindowInput[]; exceptions: AvailabilityExceptionInput[] },
): Promise<void> {
  const conflicts = await findAvailabilityConflicts(lifterId, input);
  if (conflicts.length > 0) throw new AvailabilityConflictError(conflicts);

  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.delete(availabilityWindows).where(eq(availabilityWindows.lifter_id, lifterId));
    await tx.delete(availabilityExceptions).where(eq(availabilityExceptions.lifter_id, lifterId));

    if (input.windows.length) {
      await tx.insert(availabilityWindows).values(
        input.windows.map((w) => ({
          lifter_id:   lifterId,
          day_of_week: w.day_of_week,
          start_time:  w.start_time,
          end_time:    w.end_time,
        })),
      );
    }
    if (input.exceptions.length) {
      await tx.insert(availabilityExceptions).values(
        input.exceptions.map((e) => ({
          lifter_id:  lifterId,
          date:       e.date,
          type:       e.type,
          start_time: e.start_time ?? null,
          end_time:   e.end_time ?? null,
        })),
      );
    }
  });
}

/**
 * Upsert the Lifter's timezone + weekly cap into user_settings without disturbing
 * notification/privacy settings. Used at onboarding completion.
 */
export async function upsertLifterCapacity(
  tx: WriteDb,
  lifterId: string,
  timezone: string,
  maxSessionsPerWeek: number,
): Promise<void> {
  await tx
    .insert(userSettings)
    .values({
      user_id:               lifterId,
      notification_prefs:    DEFAULT_NOTIFICATION_PREFS,
      timezone,
      max_sessions_per_week: maxSessionsPerWeek,
    })
    .onConflictDoUpdate({
      target: userSettings.user_id,
      set:    { timezone, max_sessions_per_week: maxSessionsPerWeek, updated_at: new Date() },
    });
}
