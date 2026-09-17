/**
 * Zoho Books client — centralizes GST invoicing for every real payment we
 * take, so Lyftrr's finance team has one place (Zoho, not us, not Razorpay's
 * own invoicing, not RevenueCat) to audit and file GST from. Two callers:
 *
 *   - routes/webhooks/razorpay.ts (subscription.activated/charged) — Lyftrr
 *     is the merchant of record for web payments, so this creates a real,
 *     taxed GST invoice (ZOHO_BOOKS_GST_TAX_ID) using the buyer's
 *     billing_state as place_of_supply, and immediately records a payment
 *     against it (money was already captured by Razorpay before this runs —
 *     there's never an "unpaid" Zoho invoice sitting open).
 *   - services/revenuecat-entitlement.service.ts (INITIAL_PURCHASE/RENEWAL)
 *     — for App Store/Play Store purchases, Apple/Google are very often the
 *     registered seller of record for GST in India, not Lyftrr. Unresolved
 *     as of this writing whether Lyftrr should charge GST on these at all —
 *     confirm with Lyftrr's accountant. Until that's answered, these are
 *     created with NO tax line (ZOHO_BOOKS_GST_TAX_ID omitted), clearly
 *     labelled in the invoice notes, for revenue reconciliation only — not
 *     represented as a customer-facing GST invoice.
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
 */
import { config } from '../config';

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
}

/**
 * Creates a Zoho Books invoice for `params` and immediately records a
 * payment against it in full — the money was already captured by Razorpay
 * or RevenueCat before this is ever called, so nothing here should leave an
 * "unpaid" invoice sitting open in Zoho. Returns the created invoice's
 * number for logging/reference, or null if invoicing isn't configured or
 * any step failed (logged, never thrown — see this file's header comment).
 */
export async function syncRevenueToZoho(params: RevenueSyncParams): Promise<{ invoiceId: string; invoiceNumber: string } | null> {
  if (!invoicingConfigured) {
    console.warn('[zoho-books] not configured (ZOHO_BOOKS_* env vars unset) — skipping invoice sync', { customerEmail: params.customerEmail });
    return null;
  }

  const contactId = await findOrCreateContactId(params.customerName, params.customerEmail);
  if (!contactId) {
    console.error('[zoho-books] could not find/create contact — skipping invoice sync', { customerEmail: params.customerEmail });
    return null;
  }

  const lineItem: Record<string, unknown> = {
    name: config.ZOHO_BOOKS_ITEM_NAME,
    description: params.description,
    rate: params.amountInr,
    quantity: 1,
  };
  if (params.chargeGst) {
    if (!config.ZOHO_BOOKS_GST_TAX_ID) {
      console.warn('[zoho-books] chargeGst requested but ZOHO_BOOKS_GST_TAX_ID is unset — invoice will post with no tax line', { customerEmail: params.customerEmail });
    } else {
      lineItem['tax_id'] = config.ZOHO_BOOKS_GST_TAX_ID;
    }
  }

  interface InvoiceCreate { invoice: { invoice_id: string; invoice_number: string; total: number } }
  const invoiceRes = await zohoFetch<InvoiceCreate>('/invoices', {
    method: 'POST',
    body: JSON.stringify({
      customer_id: contactId,
      place_of_supply: params.billingState ?? config.ZOHO_BOOKS_COMPANY_STATE,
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

  return { invoiceId, invoiceNumber };
}
