export interface SessionPaymentReceiptData {
  riserName: string;
  lifterName: string;
  /** ISO timestamp, or null if the session hasn't been scheduled yet. */
  sessionDateIso: string | null;
  /** null if the offering was deleted after booking. */
  offeringTitle: string | null;
  amountInr: number;
  /** null in the rare case a payment was captured with no recorded order id. */
  orderId: string | null;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Every interpolated value below is user-controlled (names, offering titles) —
 * always escape before it touches the HTML body. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

function formatSessionDate(iso: string | null): string {
  if (!iso) return 'To be scheduled';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
}

function formatAmount(amountInr: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amountInr);
}

/**
 * Renders the FR-027 session-payment receipt — session date, Lifter name,
 * amount paid, order ID. First HTML email template in this codebase; kept as
 * one self-contained function (no shared layout/templating abstraction) since
 * there's exactly one caller so far — build a shared layout once a second HTML
 * template actually needs one.
 */
export function renderSessionPaymentReceiptEmail(data: SessionPaymentReceiptData): { html: string; text: string } {
  const sessionDate = formatSessionDate(data.sessionDateIso);
  const amount = formatAmount(data.amountInr);
  const offeringTitle = data.offeringTitle ?? 'Your Lyftrr session';
  const orderId = data.orderId ?? 'N/A';

  const riserName = escapeHtml(data.riserName);
  const lifterName = escapeHtml(data.lifterName);
  const offeringTitleHtml = escapeHtml(offeringTitle);
  const sessionDateHtml = escapeHtml(sessionDate);
  const amountHtml = escapeHtml(amount);
  const orderIdHtml = escapeHtml(orderId);

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
      <h1 style="font-size: 20px; margin-bottom: 8px;">Payment received</h1>
      <p style="color: #444; margin-bottom: 24px;">Hi ${riserName}, thanks for booking with Lyftrr. Here's your receipt.</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr><td style="padding: 8px 0; color: #666;">Session</td><td style="padding: 8px 0; text-align: right;">${offeringTitleHtml}</td></tr>
        <tr><td style="padding: 8px 0; color: #666;">Lifter</td><td style="padding: 8px 0; text-align: right;">${lifterName}</td></tr>
        <tr><td style="padding: 8px 0; color: #666;">Session date</td><td style="padding: 8px 0; text-align: right;">${sessionDateHtml}</td></tr>
        <tr><td style="padding: 8px 0; color: #666; border-top: 1px solid #eee;">Amount paid</td><td style="padding: 8px 0; text-align: right; border-top: 1px solid #eee; font-weight: bold;">${amountHtml}</td></tr>
        <tr><td style="padding: 8px 0; color: #666;">Order ID</td><td style="padding: 8px 0; text-align: right; color: #666;">${orderIdHtml}</td></tr>
      </table>
      <p style="color: #888; font-size: 12px; margin-top: 32px;">This is an automated receipt from Lyftrr. If you didn't make this payment, please contact support immediately.</p>
    </div>
  `.trim();

  const text = [
    `Payment received`,
    ``,
    `Hi ${data.riserName}, thanks for booking with Lyftrr. Here's your receipt.`,
    ``,
    `Session: ${offeringTitle}`,
    `Lifter: ${data.lifterName}`,
    `Session date: ${sessionDate}`,
    `Amount paid: ${amount}`,
    `Order ID: ${orderId}`,
    ``,
    `This is an automated receipt from Lyftrr. If you didn't make this payment, please contact support immediately.`,
  ].join('\n');

  return { html, text };
}
