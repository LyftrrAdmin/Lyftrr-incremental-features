import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { sessionPayments, sessions, users } from '../db/schema';
import { syncRevenueToZoho } from '../lib/zoho-books';

/**
 * How long a Zoho-invoicing lease (session_payments.zoho_invoicing_at) blocks
 * another attempt — long enough for the Zoho round trips (about 1-2s), short
 * enough that a process that died mid-call doesn't leave the payment
 * un-invoiced until someone notices.
 */
const INVOICING_LEASE_MINUTES = 5;

/** Customer-facing line-item name on the Riser's invoice. */
const SESSION_LINE_ITEM_NAME = 'Lyftrr Mentoring Session';

export type SessionInvoiceOutcome =
  | 'invoiced'
  | 'not_found'
  | 'already_invoiced_or_in_progress'
  | 'zoho_skipped_or_failed'
  | 'error';

export interface SessionInvoiceInput {
  sessionPaymentId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
}

/**
 * Issues the Zoho Books GST tax invoice to the Riser for a session they just
 * paid for, records the payment against it, and has Zoho email it (Zoho's
 * default sender and template). Called from handlePaymentCaptured, so it runs
 * exactly when the money is confirmed, whichever of the two callers (Razorpay
 * webhook / the Riser's browser verify call) got there first.
 *
 * The invoice is for the FULL amount the Riser paid (amount_paise, which
 * includes Lyftrr's platform fee) with GST backed out of it — Lyftrr is the
 * invoicing party for the session. That is a deliberate tax position
 * (confirmed with the accountant); the fee-only GST figure
 * session_payments.platform_fee_gst_paise is unrelated bookkeeping.
 *
 * Idempotent and never throws, exactly like plan-order-invoicing.ts: the row
 * is claimed with a conditional UPDATE before Zoho is called, zoho_invoice_id
 * is written only once the invoice exists, and the claim is released if Zoho
 * fails. A Zoho problem must never affect the payment that already succeeded.
 *
 * Known limits, on purpose: place of supply is Lyftrr's own state until
 * checkout collects the Riser's billing state; a refunded session keeps its
 * invoice (the credit note is issued by hand in Zoho); a failed Zoho call is
 * logged but not retried automatically.
 */
export async function invoiceSessionPayment(input: SessionInvoiceInput): Promise<SessionInvoiceOutcome> {
  const { sessionPaymentId, razorpayOrderId, razorpayPaymentId } = input;
  let claimed = false;
  let createdInvoice: { invoiceId: string; invoiceNumber: string } | null = null;

  try {
    const db = getDb();

    const [claim] = await db
      .update(sessionPayments)
      .set({ zoho_invoicing_at: new Date() })
      .where(and(
        eq(sessionPayments.id, sessionPaymentId),
        isNull(sessionPayments.zoho_invoice_id),
        or(
          isNull(sessionPayments.zoho_invoicing_at),
          lt(sessionPayments.zoho_invoicing_at, sql`now() - make_interval(mins => ${INVOICING_LEASE_MINUTES})`),
        ),
      ))
      .returning({
        id: sessionPayments.id,
        session_id: sessionPayments.session_id,
        riser_id: sessionPayments.riser_id,
        lifter_id: sessionPayments.lifter_id,
        amount_paise: sessionPayments.amount_paise,
      });

    if (!claim) {
      const [existing] = await db
        .select({ id: sessionPayments.id })
        .from(sessionPayments)
        .where(eq(sessionPayments.id, sessionPaymentId))
        .limit(1);
      return existing ? 'already_invoiced_or_in_progress' : 'not_found';
    }
    claimed = true;

    const [riser] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, claim.riser_id)).limit(1);
    const [lifter] = await db.select({ name: users.name }).from(users).where(eq(users.id, claim.lifter_id)).limit(1);
    const [session] = await db.select({ topic: sessions.topic }).from(sessions).where(eq(sessions.id, claim.session_id)).limit(1);

    if (!riser) {
      console.error('[session-invoicing] Riser row missing — cannot invoice', { sessionPaymentId, riserId: claim.riser_id });
      await releaseClaim(sessionPaymentId);
      return 'zoho_skipped_or_failed';
    }

    const invoice = await syncRevenueToZoho({
      customerName: riser.name,
      customerEmail: riser.email,
      amountInr: claim.amount_paise / 100,
      description: `Lyftrr mentoring session — ${session?.topic ?? 'Session'} with ${lifter?.name ?? 'your Lifter'}`,
      lineItemName: SESSION_LINE_ITEM_NAME,
      chargeGst: true,
      emailInvoice: true,
      note: `Razorpay order ${razorpayOrderId} / payment ${razorpayPaymentId} / session ${claim.session_id}`,
    });

    if (!invoice) {
      // syncRevenueToZoho has already logged the specific reason.
      await releaseClaim(sessionPaymentId);
      return 'zoho_skipped_or_failed';
    }
    createdInvoice = invoice;

    await db
      .update(sessionPayments)
      .set({
        zoho_invoice_id: invoice.invoiceId,
        zoho_invoice_number: invoice.invoiceNumber,
        updated_at: new Date(),
      })
      .where(eq(sessionPayments.id, sessionPaymentId));

    console.info('[session-invoicing] Zoho invoice created', {
      sessionPaymentId,
      invoiceNumber: invoice.invoiceNumber,
      emailed: invoice.emailed,
    });
    return 'invoiced';
  } catch (err) {
    console.error('[session-invoicing] unexpected error', { sessionPaymentId, err });
    if (createdInvoice) {
      // The invoice exists in Zoho but we couldn't record it. Keep the lease
      // (it goes stale after INVOICING_LEASE_MINUTES) instead of releasing it
      // immediately — an instant retry would create a duplicate GST invoice.
      console.error('[session-invoicing] invoice created in Zoho but not recorded on session_payments — reconcile manually', {
        sessionPaymentId,
        invoiceId: createdInvoice.invoiceId,
        invoiceNumber: createdInvoice.invoiceNumber,
      });
    } else if (claimed) {
      await releaseClaim(sessionPaymentId).catch(() => undefined);
    }
    return 'error';
  }
}

async function releaseClaim(sessionPaymentId: string): Promise<void> {
  await getDb()
    .update(sessionPayments)
    .set({ zoho_invoicing_at: null })
    .where(and(eq(sessionPayments.id, sessionPaymentId), isNull(sessionPayments.zoho_invoice_id)));
}
