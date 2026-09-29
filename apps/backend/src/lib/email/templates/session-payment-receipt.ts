import { escapeHtml, renderDetailRows, renderEmailLayout, renderParagraph } from '../layout';
import { formatAmountInr, formatSessionDate } from '../format';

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

/**
 * Renders the FR-027 session-payment receipt — session date, Lifter name,
 * amount paid, order ID — on the shared email layout (lib/email/layout.ts,
 * which escapes every interpolated value).
 */
export function renderSessionPaymentReceiptEmail(data: SessionPaymentReceiptData): { html: string; text: string } {
  const sessionDate = formatSessionDate(data.sessionDateIso);
  const amount = formatAmountInr(data.amountInr);
  const offeringTitle = data.offeringTitle ?? 'Your Lyftrr session';
  const orderId = data.orderId ?? 'N/A';

  const html = renderEmailLayout({
    heading: 'Payment received',
    preheader: `Receipt for your Lyftrr session — ${amount}`,
    bodyHtml:
      renderParagraph(`Hi ${escapeHtml(data.riserName)}, thanks for booking with Lyftrr. Here's your receipt.`) +
      renderDetailRows([
        { label: 'Session', value: offeringTitle },
        { label: 'Lifter', value: data.lifterName },
        { label: 'Session date', value: sessionDate },
        { label: 'Amount paid', value: amount, emphasis: true },
        { label: 'Order ID', value: orderId },
      ]),
    footnote: "This is an automated receipt from Lyftrr. If you didn't make this payment, please contact support immediately.",
  });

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
