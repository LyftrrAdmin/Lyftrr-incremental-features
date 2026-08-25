import { describe, it, expect } from 'vitest';
import { renderSessionPaymentReceiptEmail } from '../session-payment-receipt';

describe('renderSessionPaymentReceiptEmail', () => {
  const baseData = {
    riserName: 'Riya Sharma',
    lifterName: 'Jhansi Mekala',
    sessionDateIso: '2026-09-01T10:30:00.000Z',
    offeringTitle: 'Frontend Career Guidance',
    amountInr: 1500,
    orderId: 'order_ABC123',
  };

  it('includes every FR-027-required field in both html and text', () => {
    const { html, text } = renderSessionPaymentReceiptEmail(baseData);

    expect(html).toContain('Frontend Career Guidance');
    expect(html).toContain('Jhansi Mekala');
    expect(html).toContain('order_ABC123');
    expect(html).toContain('₹1,500.00');

    expect(text).toContain('Frontend Career Guidance');
    expect(text).toContain('Jhansi Mekala');
    expect(text).toContain('order_ABC123');
    expect(text).toContain('₹1,500.00');
  });

  it('escapes HTML-significant characters in user-controlled fields (XSS-into-email-body guard)', () => {
    const { html, text } = renderSessionPaymentReceiptEmail({
      ...baseData,
      riserName: '<script>alert(1)</script>',
      lifterName: 'O\'Brien & "The Coach"',
      offeringTitle: '<b>Bold</b> & Fancy',
    });

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('O&#39;Brien &amp; &quot;The Coach&quot;');
    expect(html).toContain('&lt;b&gt;Bold&lt;/b&gt; &amp; Fancy');

    // Plain-text body is never HTML-parsed — must NOT be escaped, or the
    // recipient would literally see "&lt;script&gt;" in a text-only client.
    expect(text).toContain('<script>alert(1)</script>');
    expect(text).toContain('O\'Brien & "The Coach"');
  });

  it('falls back gracefully when the session has no scheduled date, offering, or order id', () => {
    const { html, text } = renderSessionPaymentReceiptEmail({
      ...baseData,
      sessionDateIso: null,
      offeringTitle: null,
      orderId: null,
    });

    expect(html).toContain('To be scheduled');
    expect(html).toContain('Your Lyftrr session');
    expect(html).toContain('N/A');
    expect(text).toContain('To be scheduled');
  });

  it('formats the amount as Indian-locale currency', () => {
    const { text } = renderSessionPaymentReceiptEmail({ ...baseData, amountInr: 99999 });
    expect(text).toContain('₹99,999.00');
  });
});
