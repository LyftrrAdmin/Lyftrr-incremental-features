import PDFDocument from 'pdfkit';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { sessions, sessionPayments, serviceOfferings, users } from '../db/schema';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { SessionForbiddenError, SessionNotFoundError } from './sessions.service';
import { fetchInvoicePdf } from '../lib/zoho-books';
import { INVOICE_MESSAGE } from '../lib/invoice-response';

/** No invoice can be served yet — never render a blank/placeholder invoice.
 * `userMessage` is the human-readable text sent alongside the error code. */
export class InvoiceNotAvailableError extends Error {
  constructor(public readonly userMessage: string = INVOICE_MESSAGE.noPayment) {
    super('invoice_not_available');
  }
}

function formatInr(paise: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
}

function formatDate(d: Date | null): string {
  if (!d) return 'Not yet scheduled';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(d);
}

export interface SessionInvoiceData {
  sessionId: string;
  topic: string;
  offeringTitle: string | null;
  scheduledAt: Date | null;
  riserName: string;
  lifterName: string;
  amountPaise: number;
  platformFeePaise: number;
  orderId: string | null;
  paymentStatus: string;
  riserId: string;
  /** Zoho Books invoice for this payment; null until invoicing has run. */
  zohoInvoiceId: string | null;
}

/**
 * Real invoice data for a session — throws (never fabricates) unless the
 * caller participated in the session AND a payment has actually been
 * captured (status beyond `created`). No GST line: GST is not computed or
 * stored anywhere in the payment path today (see session-payment.ts's
 * PLATFORM_FEE_PCT split), so this doesn't invent a figure for it.
 */
export async function loadSessionInvoiceData(
  ctx: TrajectoryAuthContext,
  sessionId: string,
): Promise<SessionInvoiceData> {
  const db = getDb();
  const [row] = await db
    .select({
      id: sessions.id,
      riser_id: sessions.riser_id,
      lifter_id: sessions.lifter_id,
      topic: sessions.topic,
      scheduled_at: sessions.scheduled_at,
      offering_title: serviceOfferings.title,
    })
    .from(sessions)
    .leftJoin(serviceOfferings, eq(serviceOfferings.id, sessions.offering_id))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row) throw new SessionNotFoundError();
  if (row.riser_id !== ctx.userId && row.lifter_id !== ctx.userId) {
    throw new SessionForbiddenError();
  }

  const [payment] = await db
    .select({
      amount_paise: sessionPayments.amount_paise,
      platform_fee_paise: sessionPayments.platform_fee_paise,
      razorpay_order_id: sessionPayments.razorpay_order_id,
      status: sessionPayments.status,
      zoho_invoice_id: sessionPayments.zoho_invoice_id,
    })
    .from(sessionPayments)
    .where(eq(sessionPayments.session_id, sessionId))
    .limit(1);
  if (!payment || payment.status === 'created') throw new InvoiceNotAvailableError();

  const [riser] = await db.select({ name: users.name }).from(users).where(eq(users.id, row.riser_id)).limit(1);
  const [lifter] = await db.select({ name: users.name }).from(users).where(eq(users.id, row.lifter_id)).limit(1);

  return {
    sessionId: row.id,
    topic: row.topic,
    offeringTitle: row.offering_title ?? null,
    scheduledAt: row.scheduled_at,
    riserName: riser?.name ?? '',
    lifterName: lifter?.name ?? '',
    amountPaise: payment.amount_paise,
    platformFeePaise: payment.platform_fee_paise,
    orderId: payment.razorpay_order_id,
    paymentStatus: payment.status,
    riserId: row.riser_id,
    zohoInvoiceId: payment.zoho_invoice_id,
  };
}

export type ResolvedSessionInvoice =
  | { kind: 'zoho'; pdf: Buffer }
  | { kind: 'legacy'; data: SessionInvoiceData };

/**
 * Decides which document the caller gets. The Riser is the customer on the
 * Zoho GST invoice, so they get Zoho's PDF — or a 409 if it doesn't exist yet
 * (never a stand-in; ZohoUnavailableError propagates for a 503). The Lifter is
 * not the invoice's customer and must not receive the Riser's tax invoice, so
 * they keep the platform-rendered session summary PDF.
 */
export async function resolveSessionInvoice(
  ctx: TrajectoryAuthContext,
  sessionId: string,
): Promise<ResolvedSessionInvoice> {
  const data = await loadSessionInvoiceData(ctx, sessionId);
  if (data.riserId !== ctx.userId) return { kind: 'legacy', data };
  if (!data.zohoInvoiceId) throw new InvoiceNotAvailableError(INVOICE_MESSAGE.pending);
  return { kind: 'zoho', pdf: await fetchInvoicePdf(data.zohoInvoiceId) };
}

/**
 * Streams a real PDF invoice. `amount_paise` is the full amount the Riser
 * paid — the platform fee is deducted from the Lifter's payout, not added on
 * top — so it's shown once as "Amount paid" plus an informational note of
 * what portion is Lyftrr's fee, never as a separate additive line.
 */
export function renderSessionInvoicePdf(data: SessionInvoiceData): PDFKit.PDFDocument {
  const doc = new PDFDocument({ size: 'A4', margin: 50 });

  doc.fontSize(20).fillColor('#000').text('Lyftrr');
  doc.moveDown(0.2);
  doc.fontSize(13).fillColor('#555').text('Session Invoice');
  doc.moveDown(1);

  doc.fontSize(10).fillColor('#000');
  const row = (label: string, value: string) => {
    const y = doc.y;
    doc.text(label, 50, y, { width: 250 });
    doc.text(value, 300, y, { width: 245, align: 'right' });
    doc.moveDown(0.6);
  };

  row('Session', data.offeringTitle ?? data.topic);
  row('Session ID', data.sessionId);
  row('Session date', formatDate(data.scheduledAt));
  row('Riser', data.riserName);
  row('Lifter', data.lifterName);
  row('Order ID', data.orderId ?? 'N/A');
  row('Payment status', data.paymentStatus);

  doc.moveDown(0.3);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#cccccc').stroke();
  doc.moveDown(0.6);

  doc.fontSize(12).font('Helvetica-Bold');
  row('Amount paid', formatInr(data.amountPaise));
  doc.font('Helvetica').fontSize(8).fillColor('#888888');
  doc.text(`Includes ${formatInr(data.platformFeePaise)} Lyftrr platform fee.`, 50, doc.y, { width: 495 });

  doc.moveDown(2);
  doc.fontSize(8).fillColor('#888888').text(
    'This is a system-generated invoice from Lyftrr. For questions, contact support.',
    50,
    doc.y,
    { width: 495 },
  );

  doc.end();
  return doc;
}
