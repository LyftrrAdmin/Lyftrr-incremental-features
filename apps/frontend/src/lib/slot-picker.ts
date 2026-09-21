// Shared slot-computation helpers for any UI that turns a Lifter's raw
// open_slots (from fetchLifterAvailability) into discrete, pickable start
// times — used by both the booking calendar (book-session) and the
// reschedule picker (RescheduleSlotPicker) so the two flows compute
// "what's actually bookable" identically.

export const SLOT_STEP_MINUTES = 30;

/** Local calendar date key, e.g. "2026-07-06". */
export function localDateKey(d: Date): string {
  return d.toLocaleDateString('en-CA');
}

export function formatTimeLabel(d: Date): string {
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
}

/**
 * Discrete bookable start times for one calendar day: every 30 min inside an
 * open slot where start + duration still fits, and not in the past.
 */
export function chipsForDay(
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
