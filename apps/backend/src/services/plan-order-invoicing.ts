import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { plans, subscriptionRecords, users } from '../db/schema';
import { syncRevenueToZoho } from '../lib/zoho-books';

/**
 * How long a Zoho-invoicing lease (subscription_records.zoho_invoicing_at)
 * blocks another attempt. Long enough for a slow Zoho round trip (contact
 * lookup + invoice + payment), short enough that a worker that died mid-call
 * doesn't leave the payment un-invoiced until someone notices.
 */
const INVOICING_LEASE_MINUTES = 5;

export type PlanOrderInvoiceOutcome =
  | 'invoiced'
  | 'not_a_plan_order'
  | 'already_invoiced_or_in_progress'
  | 'zoho_skipped_or_failed'
  | 'error';

export interface PlanOrderInvoiceInput {
  /** Razorpay order id — subscription_records.razorpay_subscription_id for a one-time /create-order purchase. */
  razorpayOrderId: string;
  razorpayPaymentId: string;
  /** Exactly what Razorpay captured, in paise (promo/proration already applied). */
  amountPaise: number;
}

/**
 * Creates the Zoho Books GST invoice for a captured one-time plan-order
 * payment (web /create-order + /verify-payment purchases). Called from the
 * Razorpay `payment.captured` webhook — the signed, retried record that money
 * really moved — so it doesn't depend on the buyer's browser reaching
 * /verify-payment, and the amount is Razorpay's own, not recomputed from the
 * plan price.
 *
 * Idempotent: the record is claimed with a conditional UPDATE before Zoho is
 * called, so a duplicate webhook delivery can't create a second invoice, and
 * zoho_invoice_id is written only once the invoice really exists. If Zoho
 * fails or invoicing is unconfigured, the claim is released and the row keeps
 * zoho_invoice_id NULL — a findable gap that a later delivery can fill.
 *
 * Never throws: like every other Zoho side effect (see lib/zoho-books.ts),
 * a failure here must not change the webhook's own response to Razorpay.
 */
export async function invoicePlanOrderPayment(input: PlanOrderInvoiceInput): Promise<PlanOrderInvoiceOutcome> {
  const { razorpayOrderId, razorpayPaymentId, amountPaise } = input;
  let claimedRecordId: string | null = null;
  let createdInvoice: { invoiceId: string; invoiceNumber: string } | null = null;

  try {
    const db = getDb();

    const [record] = await db
      .select()
      .from(subscriptionRecords)
      .where(and(
        eq(subscriptionRecords.razorpay_subscription_id, razorpayOrderId),
        eq(subscriptionRecords.provider, 'razorpay'),
      ))
      .limit(1);

    // Every non-plan payment (Lifter session orders live in session_payments,
    // recurring-subscription charges are keyed by their sub_ id) lands here.
    if (!record) return 'not_a_plan_order';

    if (record.zoho_invoice_id) return 'already_invoiced_or_in_progress';

    const [claimed] = await db
      .update(subscriptionRecords)
      .set({ zoho_invoicing_at: new Date() })
      .where(and(
        eq(subscriptionRecords.id, record.id),
        isNull(subscriptionRecords.zoho_invoice_id),
        or(
          isNull(subscriptionRecords.zoho_invoicing_at),
          lt(subscriptionRecords.zoho_invoicing_at, sql`now() - make_interval(mins => ${INVOICING_LEASE_MINUTES})`),
        ),
      ))
      .returning({ id: subscriptionRecords.id });

    if (!claimed) return 'already_invoiced_or_in_progress';
    claimedRecordId = claimed.id;

    const [buyer] = await db.select().from(users).where(eq(users.id, record.user_id)).limit(1);
    const [plan] = await db.select().from(plans).where(eq(plans.slug, record.plan_slug)).limit(1);

    if (!buyer) {
      console.error('[plan-order-invoicing] buyer row missing — cannot invoice', { razorpayOrderId, userId: record.user_id });
      await releaseClaim(claimedRecordId);
      return 'zoho_skipped_or_failed';
    }

    const invoice = await syncRevenueToZoho({
      customerName: buyer.name,
      customerEmail: buyer.email,
      amountInr: amountPaise / 100,
      description: plan?.display_name ?? record.plan_slug,
      billingState: record.billing_state ?? undefined,
      chargeGst: true,
      emailInvoice: true,
      note: `Razorpay order ${razorpayOrderId} / payment ${razorpayPaymentId}`,
    });

    if (!invoice) {
      // syncRevenueToZoho has already logged the specific reason.
      await releaseClaim(claimedRecordId);
      return 'zoho_skipped_or_failed';
    }
    createdInvoice = invoice;

    await db
      .update(subscriptionRecords)
      .set({
        zoho_invoice_id: invoice.invoiceId,
        zoho_invoice_number: invoice.invoiceNumber,
        updated_at: new Date(),
      })
      .where(eq(subscriptionRecords.id, record.id));

    console.info('[plan-order-invoicing] Zoho invoice created', {
      razorpayOrderId,
      razorpayPaymentId,
      invoiceNumber: invoice.invoiceNumber,
    });
    return 'invoiced';
  } catch (err) {
    console.error('[plan-order-invoicing] unexpected error', { razorpayOrderId, razorpayPaymentId, err });
    if (createdInvoice) {
      // The invoice exists in Zoho but we couldn't record it. Keep the lease
      // (it goes stale after INVOICING_LEASE_MINUTES) rather than releasing it
      // immediately — an instant retry would create a duplicate GST invoice.
      // Reconcile by hand from these ids.
      console.error('[plan-order-invoicing] invoice created in Zoho but not recorded on subscription_records — reconcile manually', {
        razorpayOrderId,
        invoiceId: createdInvoice.invoiceId,
        invoiceNumber: createdInvoice.invoiceNumber,
      });
    } else if (claimedRecordId) {
      await releaseClaim(claimedRecordId).catch(() => undefined);
    }
    return 'error';
  }
}

async function releaseClaim(recordId: string): Promise<void> {
  await getDb()
    .update(subscriptionRecords)
    .set({ zoho_invoicing_at: null })
    .where(and(eq(subscriptionRecords.id, recordId), isNull(subscriptionRecords.zoho_invoice_id)));
}
