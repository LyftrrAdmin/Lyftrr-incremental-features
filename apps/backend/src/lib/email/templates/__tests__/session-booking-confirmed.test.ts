import { describe, it, expect } from 'vitest';
import { renderSessionBookingConfirmedEmail } from '../session-booking-confirmed';

const base = {
  recipientName: 'Riya Sharma',
  counterpartName: 'Jhansi Mekala',
  offeringTitle: 'Frontend Career Guidance',
  sessionDateIso: '2026-09-01T10:30:00.000Z',
};

describe('renderSessionBookingConfirmedEmail', () => {
  it('shows the session, the other person and the IST date in html and text', () => {
    const { html, text } = renderSessionBookingConfirmedEmail(base);

    for (const body of [html, text]) {
      expect(body).toContain('Frontend Career Guidance');
      expect(body).toContain('Jhansi Mekala');
      expect(body).toContain('1 September 2026');
      expect(body).toContain('4:00');
    }
    expect(html).toContain('Hi Riya Sharma');
    expect(html).toContain('calendar invite is attached');
  });

  it('escapes user-controlled names and titles in the html but not the plain text', () => {
    const { html, text } = renderSessionBookingConfirmedEmail({
      ...base,
      recipientName: '<script>alert(1)</script>',
      counterpartName: 'O\'Brien & "Coach"',
      offeringTitle: '<b>Bold</b>',
    });

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>Bold</b>');
    expect(html).toContain('O&#39;Brien &amp; &quot;Coach&quot;');
    expect(text).toContain('O\'Brien & "Coach"');
  });

  it('falls back to a generic session name when the offering was deleted', () => {
    const { html, text } = renderSessionBookingConfirmedEmail({ ...base, offeringTitle: null });

    expect(html).toContain('Your Lyftrr session');
    expect(text).toContain('Session: Your Lyftrr session');
  });
});
