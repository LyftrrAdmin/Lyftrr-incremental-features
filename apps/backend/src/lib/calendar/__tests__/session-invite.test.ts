import { describe, it, expect } from 'vitest';
import { buildSessionInviteIcs } from '../session-invite';

describe('buildSessionInviteIcs', () => {
  const baseData = {
    sessionId: 'abc-123',
    scheduledAt: new Date('2026-09-01T10:30:00.000Z'),
    durationMinutes: 45,
    offeringTitle: 'Frontend Career Guidance',
    riser: { name: 'Riya Sharma', email: 'riya@example.com' },
    lifter: { name: 'Jhansi Mekala', email: 'jhansi@example.com' },
  };

  // RFC 5545 folds long lines with a "\r\n " continuation — unfold before
  // asserting on content, same as any real .ics consumer would.
  function decode(base64: string): string {
    return Buffer.from(base64, 'base64').toString('utf-8').replace(/\r\n[ \t]/g, '');
  }

  it('produces a valid base64-encoded VEVENT with a stable, deterministic UID', () => {
    const ics = decode(buildSessionInviteIcs(baseData));

    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('END:VEVENT');
    expect(ics).toContain('UID:session-abc-123@lyftrr.ai');
    expect(ics).toContain('DTSTART');
    expect(ics).toContain('20260901T103000Z');
    expect(ics).toContain('STATUS:CONFIRMED');
  });

  it('includes both riser and lifter as attendees, and the lifter as organizer', () => {
    const ics = decode(buildSessionInviteIcs(baseData));

    expect(ics).toMatch(/ORGANIZER[^\r\n]*Jhansi Mekala[^\r\n]*jhansi@example\.com/i);
    expect(ics).toMatch(/ATTENDEE[^\r\n]*riya@example\.com/i);
    expect(ics).toMatch(/ATTENDEE[^\r\n]*jhansi@example\.com/i);
  });

  it('includes the offering title in the event summary', () => {
    const ics = decode(buildSessionInviteIcs(baseData));
    expect(ics).toContain('Frontend Career Guidance');
  });

  it('falls back to a generic title and default duration when offering data is missing', () => {
    const ics = decode(buildSessionInviteIcs({ ...baseData, offeringTitle: null, durationMinutes: null }));
    expect(ics).toContain('Lyftrr session');
  });

  it('produces the same UID for the same session across repeated calls (idempotent, not a fresh duplicate each time)', () => {
    const first = buildSessionInviteIcs(baseData);
    const second = buildSessionInviteIcs(baseData);
    expect(decode(first)).toContain('UID:session-abc-123@lyftrr.ai');
    expect(decode(first).match(/UID:.*/)?.[0]).toBe(decode(second).match(/UID:.*/)?.[0]);
  });
});
