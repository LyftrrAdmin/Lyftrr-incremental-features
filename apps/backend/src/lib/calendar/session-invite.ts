import { createEvent } from 'ics';
import type { DateArray } from 'ics';

const DEFAULT_DURATION_MINUTES = 60;

export interface SessionInviteData {
  sessionId: string;
  scheduledAt: Date;
  /** Minutes; falls back to DEFAULT_DURATION_MINUTES if the offering has none. */
  durationMinutes: number | null;
  offeringTitle: string | null;
  riser: { name: string; email: string };
  lifter: { name: string; email: string };
}

function toUtcDateArray(date: Date): DateArray {
  return [
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
  ];
}

/**
 * Builds a base64-encoded .ics calendar invite for a confirmed session, sent
 * once with the booking-confirmation email (not re-attached on every
 * reminder). A stable, deterministic uid means a future re-send of the same
 * event is recognized by calendar clients as an update, not a duplicate.
 */
export function buildSessionInviteIcs(data: SessionInviteData): string {
  const title = data.offeringTitle ? `Lyftrr: ${data.offeringTitle}` : 'Lyftrr session';

  const result = createEvent({
    uid: `session-${data.sessionId}@lyftrr.ai`,
    start: toUtcDateArray(data.scheduledAt),
    startInputType: 'utc',
    startOutputType: 'utc',
    duration: { minutes: data.durationMinutes ?? DEFAULT_DURATION_MINUTES },
    title,
    description: `${title} on Lyftrr — join from the Lyftrr app at your scheduled time.`,
    organizer: { name: data.lifter.name, email: data.lifter.email },
    attendees: [
      { name: data.riser.name, email: data.riser.email, rsvp: true, role: 'REQ-PARTICIPANT' },
      { name: data.lifter.name, email: data.lifter.email, rsvp: true, role: 'REQ-PARTICIPANT' },
    ],
    status: 'CONFIRMED',
  });

  if (result.error || !result.value) {
    throw result.error ?? new Error('ics_generation_failed');
  }

  return Buffer.from(result.value, 'utf-8').toString('base64');
}
