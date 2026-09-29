/**
 * Zoho Books client — centralizes GST invoicing for every real payment we
 * take, so Lyftrr's finance team has one place (Zoho, not us, not Razorpay's
 * own invoicing, not RevenueCat) to audit and file GST from. Two callers:
 *
 *   - routes/webhooks/razorpay.ts (subscription.activated/charged) — Lyftrr
 *     is the merchant of record for web payments, so this creates a real,
 *     taxed GST invoice using the buyer's billing_state as place_of_supply
 *     — ZOHO_BOOKS_GST_TAX_ID (CGST+SGST) if that matches
 *     ZOHO_BOOKS_COMPANY_STATE, ZOHO_BOOKS_IGST_TAX_ID otherwise; Zoho does
 *     not switch this itself (see resolveGstTaxId's comment) — and
 *     immediately records a payment against it (money was already captured
 *     by Razorpay before this runs — there's never an "unpaid" Zoho invoice
 *     sitting open).
 *   - services/revenuecat-entitlement.service.ts (INITIAL_PURCHASE/RENEWAL)
 *     — for App Store/Play Store purchases, Apple/Google are very often the
 *     registered seller of record for GST in India, not Lyftrr. Unresolved
 *     as of this writing whether Lyftrr should charge GST on these at all —
 *     confirm with Lyftrr's accountant. Until that's answered, these are
 *     created with NO tax line (ZOHO_BOOKS_GST_TAX_ID omitted), clearly
 *     labelled in the invoice notes, for revenue reconciliation only — not
 *     represented as a customer-facing GST invoice.
 *   - services/plan-order-invoicing.ts and services/session-invoicing.ts
 *     (payment.captured for a one-time plan order / a Riser's session payment)
 *     — the same taxed Razorpay invoice as the first bullet, and these two also
 *     opt in to `emailInvoice` so Zoho emails the finished invoice to the buyer.
 *
 * One-time setup (Self Client, no user-facing OAuth):
 *   1. https://api-console.zoho.in (or .com/.eu per your Zoho DC) -> Add
 *      Client -> Self Client.
 *   2. Generate a grant token with scope ZohoBooks.fullaccess.all.
 *   3. Exchange it once for a refresh token:
 *        POST {accounts-domain}/oauth/v2/token
 *          ?grant_type=authorization_code&client_id=...&client_secret=...
 *          &redirect_uri=...&code={grant_token}
 *      The response's refresh_token is ZOHO_BOOKS_REFRESH_TOKEN — it doesn't
 *      expire until revoked; nothing in this file needs the grant token again.
 *
 * Every public function here is a best-effort side effect, not a
 * precondition for anything: on any failure (unconfigured, network, a real
 * Zoho API error) it logs and returns null/void, exactly like this repo's
 * existing pattern for Postmark email. A Zoho outage must never affect a
 * webhook's own response to Razorpay/RevenueCat, and must never be reported
 * back to a user as their payment having failed.
 *
 * Zoho has no sandbox/test mode of its own (confirmed empirically — a real
 * Zoho org has exactly one environment). Every ZOHO_BOOKS_* credential here
 * points at that one real org, on every environment we run in — dev/local
 * included. So syncRevenueToZoho refuses to run unless RAZORPAY_KEY_ID is a
 * live key (rzp_live_...).
 *
 * NOT gated on NODE_ENV — verified directly against both real deployments
 * (2026-09-18): the dev VM sets NODE_ENV=production (unrelated to real
 * money — just how that box is configured) while still using Razorpay TEST
 * keys (rzp_test_...); real prod is the only place with an rzp_live_ key.
 * An earlier version of this gate checked NODE_ENV and would have let a
 * test-mode Razorpay webhook on the dev VM create a real Zoho invoice.
 * dev/local can also run RevenueCat with REVENUECAT_ALLOW_SANDBOX=true for
 * testing — neither that nor a test-mode Razorpay payment is real money,
 * and without this gate either would silently create a real invoice in
 * Lyftrr's real Zoho books for a payment that never actually happened.
 */
import { config } from '../config';

function isLiveRazorpay(): boolean {
  return !!config.RAZORPAY_KEY_ID?.startsWith('rzp_live_');
}

const invoicingConfigured = !!(
  config.ZOHO_BOOKS_CLIENT_ID &&
  config.ZOHO_BOOKS_CLIENT_SECRET &&
  config.ZOHO_BOOKS_REFRESH_TOKEN &&
  config.ZOHO_BOOKS_ORGANIZATION_ID
);

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string | null> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now()) {
    return cachedAccessToken.token;
  }
  const { ZOHO_BOOKS_CLIENT_ID: clientId, ZOHO_BOOKS_CLIENT_SECRET: clientSecret, ZOHO_BOOKS_REFRESH_TOKEN: refreshToken } = config;
  if (!clientId || !clientSecret || !refreshToken) return null;

  const url = new URL(`${config.ZOHO_BOOKS_ACCOUNTS_DOMAIN}/oauth/v2/token`);
  url.searchParams.set('grant_type', 'refresh_token');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('client_secret', clientSecret);
  url.searchParams.set('refresh_token', refreshToken);

  const res = await fetch(url, { method: 'POST' });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !body.access_token) {
    console.error('[zoho-books] token refresh failed', { status: res.status, error: body.error });
    return null;
  }
  // Refresh 60s early so a call never races an about-to-expire token.
  cachedAccessToken = { token: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 - 60_000 };
  return cachedAccessToken.token;
}

async function zohoFetch<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  const token = await getAccessToken();
  const organizationId = config.ZOHO_BOOKS_ORGANIZATION_ID;
  if (!token || !organizationId) return null;

  const url = new URL(`${config.ZOHO_BOOKS_API_DOMAIN}/books/v3${path}`);
  url.searchParams.set('organization_id', organizationId);

  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as T & { code?: number; message?: string };
  if (!res.ok) {
    console.error('[zoho-books] API call failed', { path, status: res.status, message: (body as { message?: string })?.message });
    return null;
  }
  return body;
}

async function findOrCreateContactId(name: string, email: string): Promise<string | null> {
  interface ContactSearch { contacts: { contact_id: string }[] }
  const existing = await zohoFetch<ContactSearch>(`/contacts?email=${encodeURIComponent(email)}`);
  const found = existing?.contacts?.[0]?.contact_id;
  if (found) return found;

  interface ContactCreate { contact: { contact_id: string } }
  const created = await zohoFetch<ContactCreate>('/contacts', {
    method: 'POST',
    body: JSON.stringify({
      contact_name: name,
      contact_persons: [{ email, is_primary_contact: true }],
    }),
  });
  return created?.contact?.contact_id ?? null;
}

export interface RevenueSyncParams {
  /** Buyer's display name (contact_name in Zoho). */
  customerName: string;
  customerEmail: string;
  /** Rupees, not paise. */
  amountInr: number;
  /** Free-text line-item description, e.g. "Lyftrr Rise — Monthly". */
  description: string;
  /**
   * Buyer's state, for place_of_supply — required for a real GST invoice
   * (Razorpay). Omit for a no-tax RevenueCat record.
   */
  billingState?: string;
  /** Include a GST line (Razorpay only) — omit entirely for RevenueCat. */
  chargeGst?: boolean;
  /** Shows up on the invoice for whoever reconciles it later. */
  note?: string;
  /**
   * Have Zoho email the finished invoice (PDF attached, Zoho's default sender,
   * our own short "payment received" subject/body) to customerEmail, via
   * POST /invoices/{id}/email — only once
   * the payment has been recorded, so the customer never receives an invoice
   * showing a balance due. Opt in for customer-facing GST invoices (Razorpay)
   * only; the no-tax RevenueCat reconciliation records must never be emailed.
   * Note `?send=true` on invoice create is NOT a substitute: it emails the
   * contact persons *attached to the invoice*, and we don't attach any.
   */
  emailInvoice?: boolean;
  /** Customer-facing line-item name; defaults to ZOHO_BOOKS_ITEM_NAME. */
  lineItemName?: string;
}

export interface RevenueSyncResult {
  invoiceId: string;
  invoiceNumber: string;
  /** True only if emailInvoice was requested and Zoho accepted the send. */
  emailed: boolean;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (v: string): string => v.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);

/**
 * Zoho sends the invoice (PDF attached) from the org's default sender. We pass
 * our own short subject/body rather than Zoho's default template on purpose:
 * that template carries a green "PAY NOW" button and "you can also choose to
 * pay it online" — wrong on an invoice that is already fully paid. A custom
 * body replaces the whole template, so the button goes with it and no Zoho-side
 * template setup is needed.
 */
async function emailInvoiceViaZoho(
  invoiceId: string,
  invoiceNumber: string,
  customerName: string,
  toEmail: string,
  totalInr: number,
): Promise<boolean> {
  const amount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(totalInr);
  const res = await zohoFetch(`/invoices/${invoiceId}/email?send_attachment=true`, {
    method: 'POST',
    body: JSON.stringify({
      to_mail_ids: [toEmail],
      subject: `Payment received — tax invoice ${invoiceNumber} from Lyftrr`,
      body:
        `<p>Dear ${escapeHtml(customerName)},</p>` +
        `<p>Thank you for your payment of ${escapeHtml(amount)}. Your GST tax invoice ${escapeHtml(invoiceNumber)} ` +
        `is attached to this email as a PDF. No further payment is due.</p>` +
        `<p>Regards,<br/>Lyftrr</p>`,
    }),
  });
  return res !== null;
}

/**
 * Creates a Zoho Books invoice for `params` and immediately records a
 * payment against it in full — the money was already captured by Razorpay
 * or RevenueCat before this is ever called, so nothing here should leave an
 * "unpaid" invoice sitting open in Zoho. Returns the created invoice's
 * number for logging/reference, or null if invoicing isn't configured or
 * any step failed (logged, never thrown — see this file's header comment).
 */
/**
 * Zoho does NOT auto-switch a single tax_id between CGST+SGST and IGST by
 * place_of_supply — confirmed empirically (2026-09-18) by submitting the
 * CGST+SGST tax group's id for an interstate test invoice and getting back
 * "IGST has to be applied as this is an interstate transaction". So this
 * compares placeOfSupply to our own registered state ourselves and picks
 * the matching tax_id, the same distinction a human filling the invoice in
 * by hand would make. Both are plain 2-letter Zoho state codes (e.g. "UP"),
 * never full names — Zoho rejects a full name outright.
 */
function resolveGstTaxId(placeOfSupply: string): string | undefined {
  const isInterState = placeOfSupply.trim().toUpperCase() !== config.ZOHO_BOOKS_COMPANY_STATE.trim().toUpperCase();
  return isInterState ? config.ZOHO_BOOKS_IGST_TAX_ID : config.ZOHO_BOOKS_GST_TAX_ID;
}

export async function syncRevenueToZoho(params: RevenueSyncParams): Promise<RevenueSyncResult | null> {
  if (!isLiveRazorpay()) {
    console.warn('[zoho-books] RAZORPAY_KEY_ID is not a live key — skipping invoice sync (Zoho has no sandbox; a test/dev payment must never create a real invoice)', { customerEmail: params.customerEmail });
    return null;
  }
  if (!invoicingConfigured) {
    console.warn('[zoho-books] not configured (ZOHO_BOOKS_* env vars unset) — skipping invoice sync', { customerEmail: params.customerEmail });
    return null;
  }

  const contactId = await findOrCreateContactId(params.customerName, params.customerEmail);
  if (!contactId) {
    console.error('[zoho-books] could not find/create contact — skipping invoice sync', { customerEmail: params.customerEmail });
    return null;
  }

  const placeOfSupply = params.billingState ?? config.ZOHO_BOOKS_COMPANY_STATE;

  const lineItem: Record<string, unknown> = {
    name: params.lineItemName ?? config.ZOHO_BOOKS_ITEM_NAME,
    description: params.description,
    rate: params.amountInr,
    quantity: 1,
  };
  let isInclusiveTax = false;
  if (params.chargeGst) {
    const taxId = resolveGstTaxId(placeOfSupply);
    if (!taxId) {
      console.warn('[zoho-books] chargeGst requested but no matching tax_id is configured for this place_of_supply — invoice will post with no tax line', { customerEmail: params.customerEmail, placeOfSupply });
    } else {
      lineItem['tax_id'] = taxId;
      isInclusiveTax = true;
    }
  }

  // amountInr is the exact amount Razorpay already captured (the fixed plan
  // price, e.g. ₹499) — never a pre-tax rate. is_inclusive_tax must be set at
  // the invoice level (not on the line item — Zoho ignores it there) or Zoho
  // adds GST on top of `rate`, inflating the invoice total (and the payment
  // recorded against it, below) beyond what was actually charged. Inclusive
  // tax backs GST out of `rate` instead, keeping the invoice total equal to
  // amountInr.
  interface InvoiceCreate { invoice: { invoice_id: string; invoice_number: string; total: number } }
  const invoiceRes = await zohoFetch<InvoiceCreate>('/invoices', {
    method: 'POST',
    body: JSON.stringify({
      customer_id: contactId,
      place_of_supply: placeOfSupply,
      is_inclusive_tax: isInclusiveTax,
      line_items: [lineItem],
      notes: params.note,
    }),
  });
  if (!invoiceRes?.invoice) {
    console.error('[zoho-books] invoice creation failed — skipping payment recording', { customerEmail: params.customerEmail });
    return null;
  }
  const { invoice_id: invoiceId, invoice_number: invoiceNumber, total } = invoiceRes.invoice;

  const paymentRes = await zohoFetch('/customerpayments', {
    method: 'POST',
    body: JSON.stringify({
      customer_id: contactId,
      amount: total,
      invoices: [{ invoice_id: invoiceId, amount_applied: total }],
    }),
  });
  if (!paymentRes) {
    // Invoice exists but is unpaid in Zoho — surfaced, not silently lost:
    // whoever reconciles Zoho will see it as outstanding and can record the
    // payment manually. Still return the invoice so it's logged on our side.
    console.error('[zoho-books] invoice created but recording payment failed — invoice left unpaid in Zoho', { invoiceId, invoiceNumber });
  }

  // Only email a settled invoice: if recording the payment failed, the customer
  // would receive an invoice showing a balance due for money they already paid.
  let emailed = false;
  if (params.emailInvoice && paymentRes) {
    emailed = await emailInvoiceViaZoho(invoiceId, invoiceNumber, params.customerName, params.customerEmail, total);
    if (!emailed) {
      console.error('[zoho-books] invoice created and paid but emailing it failed — send it from Zoho Books', { invoiceId, invoiceNumber });
    }
  }

  return { invoiceId, invoiceNumber, emailed };
}

/**
 * Zoho could not hand back an invoice PDF we know exists (not configured,
 * token refresh failed, network/timeout, non-2xx, or a non-PDF body). Unlike
 * every other function in this file this one *throws*: it is a read on the
 * user's own request path, not a best-effort side effect of a payment, so the
 * caller must be able to tell "Zoho is down" apart from "no such invoice" and
 * surface an honest retryable error instead of guessing.
 */
export class ZohoUnavailableError extends Error {
  constructor(reason: string) {
    super(`zoho_unavailable: ${reason}`);
  }
}

const INVOICE_PDF_TIMEOUT_MS = 15_000;

/**
 * Downloads the Zoho-rendered PDF of an existing invoice
 * (GET /invoices/{id}?accept=pdf). Deliberately not routed through zohoFetch:
 * that helper parses every body as JSON and swallows failures into null.
 */
export async function fetchInvoicePdf(invoiceId: string): Promise<Buffer> {
  const token = await getAccessToken().catch(() => null);
  const organizationId = config.ZOHO_BOOKS_ORGANIZATION_ID;
  if (!invoicingConfigured || !token || !organizationId) {
    throw new ZohoUnavailableError('not configured or token refresh failed');
  }

  const url = new URL(`${config.ZOHO_BOOKS_API_DOMAIN}/books/v3/invoices/${encodeURIComponent(invoiceId)}`);
  url.searchParams.set('organization_id', organizationId);
  url.searchParams.set('accept', 'pdf');

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
      signal: AbortSignal.timeout(INVOICE_PDF_TIMEOUT_MS),
    });
  } catch (err) {
    console.error('[zoho-books] invoice PDF fetch failed', { invoiceId, error: (err as Error).message });
    throw new ZohoUnavailableError('request failed or timed out');
  }

  if (!res.ok) {
    console.error('[zoho-books] invoice PDF fetch rejected', { invoiceId, status: res.status });
    throw new ZohoUnavailableError(`status ${res.status}`);
  }
  if (!res.headers.get('content-type')?.toLowerCase().includes('application/pdf')) {
    console.error('[zoho-books] invoice PDF fetch returned a non-PDF body', { invoiceId, contentType: res.headers.get('content-type') });
    throw new ZohoUnavailableError('non-PDF response');
  }
  return Buffer.from(await res.arrayBuffer());
}
