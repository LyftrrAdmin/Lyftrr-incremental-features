import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// zoho-books.ts reads its config (and the "is this a live Razorpay key" gate)
// at import time, so the env must exist before the module is imported.
vi.hoisted(() => {
  Object.assign(process.env, {
    RAZORPAY_KEY_ID: 'rzp_live_unit_test',
    ZOHO_BOOKS_CLIENT_ID: 'cid',
    ZOHO_BOOKS_CLIENT_SECRET: 'csecret',
    ZOHO_BOOKS_REFRESH_TOKEN: 'rtoken',
    ZOHO_BOOKS_ORGANIZATION_ID: 'org1',
    ZOHO_BOOKS_GST_TAX_ID: 'tax_cgst_sgst',
    ZOHO_BOOKS_IGST_TAX_ID: 'tax_igst',
    ZOHO_BOOKS_COMPANY_STATE: 'UP',
    ZOHO_BOOKS_API_DOMAIN: 'https://zoho.test',
    ZOHO_BOOKS_ACCOUNTS_DOMAIN: 'https://accounts.zoho.test',
  });
});

import { syncRevenueToZoho, fetchInvoicePdf, ZohoUnavailableError } from '../zoho-books';

interface Call { method: string; path: string; search: URLSearchParams; body: Record<string, unknown> | null }

let calls: Call[];
let failPayment = false;
let failEmail = false;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  calls = [];
  failPayment = false;
  failEmail = false;
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input.toString());
    const method = init?.method ?? 'GET';
    if (url.hostname === 'accounts.zoho.test') return json({ access_token: 'tok', expires_in: 3600 });

    const path = url.pathname.replace('/books/v3', '');
    calls.push({ method, path, search: url.searchParams, body: init?.body ? JSON.parse(init.body as string) : null });

    if (path === '/contacts' && method === 'GET') return json({ contacts: [{ contact_id: 'c1' }] });
    if (path === '/invoices' && method === 'POST') return json({ invoice: { invoice_id: 'i1', invoice_number: 'Lyftrr/9', total: 118 } });
    if (path === '/customerpayments') return failPayment ? json({ message: 'no' }, 400) : json({ payment: { payment_id: 'p1' } });
    if (path === '/invoices/i1/email') return failEmail ? json({ message: 'no' }, 400) : json({ message: 'Your invoice has been sent.' });
    return json({}, 404);
  }));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const base = { customerName: 'Asha Rao', customerEmail: 'asha@example.com', amountInr: 118, description: 'A session', chargeGst: true };
const emailCall = () => calls.find((c) => c.path === '/invoices/i1/email');
function requireEmailCall(): Call {
  const c = emailCall();
  if (!c) throw new Error('expected an email call to Zoho, but none was made');
  return c;
}

describe('syncRevenueToZoho — emailing the invoice', () => {
  it('does not email unless asked to (the no-tax RevenueCat records must never be emailed)', async () => {
    const res = await syncRevenueToZoho({ ...base, chargeGst: false });

    expect(res).toEqual({ invoiceId: 'i1', invoiceNumber: 'Lyftrr/9', emailed: false });
    expect(emailCall()).toBeUndefined();
  });

  it('emails through Zoho after the payment is recorded, with the PDF attached and our own subject/body', async () => {
    const res = await syncRevenueToZoho({ ...base, emailInvoice: true });

    expect(res?.emailed).toBe(true);
    const order = calls.map((c) => c.path);
    expect(order.indexOf('/customerpayments')).toBeLessThan(order.indexOf('/invoices/i1/email'));

    const email = requireEmailCall();
    expect(email.method).toBe('POST');
    expect(email.search.get('send_attachment')).toBe('true');
    expect(email.search.get('organization_id')).toBe('org1');
    expect(email.body).toMatchObject({ to_mail_ids: ['asha@example.com'] });
    expect(email.body?.['subject']).toBe('Payment received — tax invoice Lyftrr/9 from Lyftrr');
    expect(String(email.body?.['body'])).toContain('₹118.00');
    // Zoho's default template has a "PAY NOW" button — wrong on a paid invoice.
    expect(String(email.body?.['body'])).not.toMatch(/pay now/i);
  });

  it('escapes the customer name in the email body', async () => {
    await syncRevenueToZoho({ ...base, customerName: '<b>Asha</b> & "Co"', emailInvoice: true });

    const body = String(requireEmailCall().body?.['body']);
    expect(body).toContain('&lt;b&gt;Asha&lt;/b&gt; &amp; &quot;Co&quot;');
    expect(body).not.toContain('<b>Asha</b>');
  });

  it('does not email an invoice whose payment could not be recorded (it would show a balance due)', async () => {
    failPayment = true;

    const res = await syncRevenueToZoho({ ...base, emailInvoice: true });

    expect(res).toEqual({ invoiceId: 'i1', invoiceNumber: 'Lyftrr/9', emailed: false });
    expect(emailCall()).toBeUndefined();
  });

  it('still returns the paid invoice when the email itself fails, so it can be recorded', async () => {
    failEmail = true;

    const res = await syncRevenueToZoho({ ...base, emailInvoice: true });

    expect(res).toEqual({ invoiceId: 'i1', invoiceNumber: 'Lyftrr/9', emailed: false });
  });
});

describe('syncRevenueToZoho — invoice contents', () => {
  it('uses the line-item name override, and the configured default otherwise', async () => {
    await syncRevenueToZoho({ ...base, lineItemName: 'Lyftrr Mentoring Session' });
    await syncRevenueToZoho(base);

    const invoiceBodies = calls.filter((c) => c.path === '/invoices' && c.method === 'POST').map((c) => c.body as { line_items: { name: string }[] });
    expect(invoiceBodies[0]?.line_items[0]?.name).toBe('Lyftrr Mentoring Session');
    expect(invoiceBodies[1]?.line_items[0]?.name).toBe('Lyftrr Subscription Revenue');
  });

  it('picks CGST+SGST for an intra-state buyer and IGST for an inter-state one', async () => {
    await syncRevenueToZoho(base); // no billing state -> Lyftrr's own state (UP)
    await syncRevenueToZoho({ ...base, billingState: 'KA' });

    const taxIds = calls
      .filter((c) => c.path === '/invoices' && c.method === 'POST')
      .map((c) => (c.body as { line_items: { tax_id: string }[] }).line_items[0]?.tax_id);
    expect(taxIds).toEqual(['tax_cgst_sgst', 'tax_igst']);
  });
});

describe('fetchInvoicePdf', () => {
  const PDF = Buffer.from('%PDF-1.4 fake');
  const pdfResponse = (status = 200, contentType = 'application/pdf') =>
    new Response(status === 200 ? PDF : JSON.stringify({ message: 'no' }), { status, headers: { 'Content-Type': contentType } });

  function stubZoho(invoiceResponse: () => Response | Promise<Response>) {
    vi.stubGlobal('fetch', vi.fn(async (input: URL | string) => {
      const url = new URL(input.toString());
      if (url.hostname === 'accounts.zoho.test') return json({ access_token: 'tok', expires_in: 3600 });
      calls.push({ method: 'GET', path: url.pathname.replace('/books/v3', ''), search: url.searchParams, body: null });
      return invoiceResponse();
    }));
  }

  it("asks Zoho for the invoice's PDF rendition and returns the bytes", async () => {
    stubZoho(() => pdfResponse());

    const out = await fetchInvoicePdf('i1');

    expect(out.equals(PDF)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.path).toBe('/invoices/i1');
    expect(calls[0]?.search.get('accept')).toBe('pdf');
    expect(calls[0]?.search.get('organization_id')).toBe('org1');
  });

  it.each([
    ['a non-2xx from Zoho', () => pdfResponse(404)],
    ['a 200 that is not a PDF', () => pdfResponse(200, 'application/json')],
    ['a network failure', () => { throw new TypeError('fetch failed'); }],
  ])('throws ZohoUnavailableError on %s — never returns a stand-in', async (_label, respond) => {
    stubZoho(respond);

    await expect(fetchInvoicePdf('i1')).rejects.toBeInstanceOf(ZohoUnavailableError);
  });
});
