import { escapeHtml, renderDetailRows, renderEmailLayout, renderParagraph } from '../layout';
import { formatSessionDate } from '../format';

export interface SessionBookingConfirmedData {
  /** The recipient's own name. */
  recipientName: string;
  /** The other person in the session. */
  counterpartName: string;
  /** null if the offering was deleted after booking. */
  offeringTitle: string | null;
  /** ISO timestamp of the scheduled slot. */
  sessionDateIso: string;
}

/**
 * The "your session is confirmed" email, sent to both the Riser and the Lifter
 * with the calendar invite attached (the attachment is added by the caller).
 * Every interpolated value is user-controlled and is escaped by the layout.
 */
export function renderSessionBookingConfirmedEmail(data: SessionBookingConfirmedData): { html: string; text: string } {
  const session = data.offeringTitle ?? 'Your Lyftrr session';
  const when = formatSessionDate(data.sessionDateIso);

  const html = renderEmailLayout({
    heading: 'Your session is confirmed',
    preheader: `${session} with ${data.counterpartName} — ${when}`,
    bodyHtml:
      renderParagraph(`Hi ${escapeHtml(data.recipientName)}, your session is booked. A calendar invite is attached to this email.`) +
      renderDetailRows([
        { label: 'Session', value: session },
        { label: 'With', value: data.counterpartName },
        { label: 'Date & time', value: when },
      ]),
  });

  const text = [
    'Your session is confirmed',
    '',
    `Hi ${data.recipientName}, your session is booked. A calendar invite is attached to this email.`,
    '',
    `Session: ${session}`,
    `With: ${data.counterpartName}`,
    `Date & time: ${when}`,
  ].join('\n');

  return { html, text };
}
