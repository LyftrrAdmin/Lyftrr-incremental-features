import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Zoho has no sandbox — never let a test reach the real client.
vi.mock('../../lib/zoho-books', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/zoho-books')>()),
  fetchInvoicePdf: vi.fn(),
}));

import express from 'express';
import request from 'supertest';
import { paymentsRouter } from '../../routes/payments';
import { sessionsRouter } from '../../routes/sessions';
import { fetchInvoicePdf, ZohoUnavailableError } from '../../lib/zoho-books';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

const fetchMock = vi.mocked(fetchInvoicePdf);
const PDF = Buffer.from('%PDF-1.4 zoho');

let pool: import('pg').Pool;
let riserId = '';
let lifterId = '';
let strangerId = '';
let sessionId = '';
let razorpayRecordId = '';
let revenuecatRecordId = '';
let pendingRecordId = '';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/payments', paymentsRouter);
  app.use('/api/sessions', sessionsRouter);
  return app;
}

const binaryParser = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

const get = (path: string, as?: string) => {
  const req = request(buildApp()).get(path).buffer(true).parse(binaryParser);
  return as ? req.set('x-lyftrr-test-user-id', as) : req;
};

d('invoice download routes (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    await pool.query(
      `INSERT INTO plans (slug, display_name, price_inr, billing_period)
       VALUES ('rise-monthly', 'Rise', 499, 'monthly') ON CONFLICT (slug) DO NOTHING`,
    );
    // Upsert, not delete-on-teardown: users can't be cleanly removed between runs (DRIFT-003).
    const mk = async (clerk: string, type: string) =>
      (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type, plan) VALUES ($1,$2,$3,$4,'discover')
         ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
        [clerk, `${clerk}@x.com`, clerk, type],
      )).rows[0].id as string;
    riserId = await mk('it-invdl-riser', 'riser');
    lifterId = await mk('it-invdl-lifter', 'lifter');
    strangerId = await mk('it-invdl-stranger', 'riser');
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [riserId]);
    await pool.query(`DELETE FROM session_payments WHERE riser_id = $1`, [riserId]);
    await pool.query(`DELETE FROM sessions WHERE riser_id = $1`, [riserId]);

    const rec = async (provider: string, zohoId: string | null) =>
      (await pool.query(
        `INSERT INTO subscription_records (user_id, plan_slug, provider, status, zoho_invoice_id)
         VALUES ($1, 'rise-monthly', $2, 'active', $3) RETURNING id`,
        [riserId, provider, zohoId],
      )).rows[0].id as string;
    razorpayRecordId = await rec('razorpay', 'zoho_inv_plan_1');
    pendingRecordId = await rec('razorpay', null);
    revenuecatRecordId = await rec('revenuecat', null);

    sessionId = (await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, topic) VALUES ($1, $2, 'Career switch') RETURNING id`,
      [riserId, lifterId],
    )).rows[0].id;
    await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status, zoho_invoice_id)
       VALUES ($1, $2, $3, 'order_it_invdl_1', 11800, 1770, 10030, 'paid', 'zoho_inv_sess_1')`,
      [sessionId, riserId, lifterId],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [riserId]);
      await pool.query(`DELETE FROM session_payments WHERE riser_id = $1`, [riserId]);
      await pool.query(`DELETE FROM sessions WHERE riser_id = $1`, [riserId]);
      await pool.end();
    }
  });

  describe('GET /api/sessions/:id/invoice', () => {
    it('serves the Riser the Zoho PDF with the same headers the clients already rely on', async () => {
      fetchMock.mockResolvedValue(PDF);

      const res = await get(`/api/sessions/${sessionId}/invoice`, riserId);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe(`attachment; filename="lyftrr-invoice-${sessionId}.pdf"`);
      expect((res.body as Buffer).equals(PDF)).toBe(true);
      expect(fetchMock).toHaveBeenCalledWith('zoho_inv_sess_1');
    });

    it('serves the Lifter the platform-rendered PDF, without touching Zoho', async () => {
      const res = await get(`/api/sessions/${sessionId}/invoice`, lifterId);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('409s with the existing error code plus a readable message while the Zoho invoice is not ready', async () => {
      await pool.query(`UPDATE session_payments SET zoho_invoice_id = NULL WHERE session_id = $1`, [sessionId]);

      const res = await request(buildApp()).get(`/api/sessions/${sessionId}/invoice`).set('x-lyftrr-test-user-id', riserId);

      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: 'invoice_not_available',
        message: 'Your invoice is still being generated. Please try again in a minute.',
      });
    });

    it('503s with a readable message when Zoho cannot serve the invoice', async () => {
      fetchMock.mockRejectedValue(new ZohoUnavailableError('status 500'));

      const res = await request(buildApp()).get(`/api/sessions/${sessionId}/invoice`).set('x-lyftrr-test-user-id', riserId);

      expect(res.status).toBe(503);
      expect(res.body.error).toBe('service_unavailable');
      expect(typeof res.body.message).toBe('string');
    });

    it('keeps 403 for a non-participant and 401 for no auth', async () => {
      expect((await request(buildApp()).get(`/api/sessions/${sessionId}/invoice`).set('x-lyftrr-test-user-id', strangerId)).status).toBe(403);
      expect((await request(buildApp()).get(`/api/sessions/${sessionId}/invoice`)).status).toBe(401);
    });
  });

  describe('GET /api/payments/billing-history/:id/invoice', () => {
    const url = (id: string) => `/api/payments/billing-history/${id}/invoice`;

    it("serves the owner's Zoho invoice PDF", async () => {
      fetchMock.mockResolvedValue(PDF);

      const res = await get(url(razorpayRecordId), riserId);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe(`attachment; filename="lyftrr-invoice-${razorpayRecordId}.pdf"`);
      expect((res.body as Buffer).equals(PDF)).toBe(true);
      expect(fetchMock).toHaveBeenCalledWith('zoho_inv_plan_1');
    });

    it("404s for someone else's record, without calling Zoho", async () => {
      const res = await request(buildApp()).get(url(razorpayRecordId)).set('x-lyftrr-test-user-id', strangerId);

      expect(res.status).toBe(404);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('409s (still generating) for a Razorpay charge Zoho has not invoiced yet', async () => {
      const res = await request(buildApp()).get(url(pendingRecordId)).set('x-lyftrr-test-user-id', riserId);

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('invoice_not_available');
      expect(res.body.message).toMatch(/still being generated/);
    });

    it('409s with a store-receipt message for a RevenueCat record — it never gets a customer invoice', async () => {
      const res = await request(buildApp()).get(url(revenuecatRecordId)).set('x-lyftrr-test-user-id', riserId);

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('invoice_not_available');
      expect(res.body.message).toMatch(/App Store or Google Play/);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('503s when Zoho cannot serve the invoice, 400s a malformed id, 401s no auth', async () => {
      fetchMock.mockRejectedValue(new ZohoUnavailableError('timeout'));
      const unavailable = await request(buildApp()).get(url(razorpayRecordId)).set('x-lyftrr-test-user-id', riserId);
      expect(unavailable.status).toBe(503);
      expect(unavailable.body.error).toBe('service_unavailable');

      expect((await request(buildApp()).get(url('not-a-uuid')).set('x-lyftrr-test-user-id', riserId)).status).toBe(400);
      expect((await request(buildApp()).get(url(razorpayRecordId))).status).toBe(401);
    });

    it('leaves App Store / Play sandbox (test) purchases out of billing-history; real charges stay', async () => {
      const sandboxId = (await pool.query(
        `INSERT INTO subscription_records (user_id, plan_slug, provider, status, environment, store, revenuecat_subscription_id)
         VALUES ($1, 'rise-monthly', 'revenuecat', 'active', 'sandbox', 'app_store', 'it-invdl-sandbox') RETURNING id`,
        [riserId],
      )).rows[0].id as string;
      const prodId = (await pool.query(
        `INSERT INTO subscription_records (user_id, plan_slug, provider, status, environment, store, revenuecat_subscription_id)
         VALUES ($1, 'rise-monthly', 'revenuecat', 'active', 'production', 'app_store', 'it-invdl-production') RETURNING id`,
        [riserId],
      )).rows[0].id as string;

      const res = await request(buildApp()).get('/api/payments/billing-history').set('x-lyftrr-test-user-id', riserId);

      expect(res.status).toBe(200);
      const ids = (res.body.invoices as Array<{ id: string }>).map((inv) => inv.id);
      expect(ids).not.toContain(sandboxId);
      expect(ids).toEqual(expect.arrayContaining([prodId, razorpayRecordId, pendingRecordId, revenuecatRecordId]));
    });

    it('adds zohoInvoiceNumber to billing-history without changing the existing invoiceNumber', async () => {
      await pool.query(`UPDATE subscription_records SET zoho_invoice_number = 'Lyftrr/42' WHERE id = $1`, [razorpayRecordId]);

      const res = await request(buildApp()).get('/api/payments/billing-history').set('x-lyftrr-test-user-id', riserId);

      const row = res.body.invoices.find((i: { id: string }) => i.id === razorpayRecordId);
      expect(row.zohoInvoiceNumber).toBe('Lyftrr/42');
      expect(row.invoiceNumber).toBe(`INV-${razorpayRecordId.replace(/-/g, '').slice(0, 8).toUpperCase()}`);
    });
  });
});
