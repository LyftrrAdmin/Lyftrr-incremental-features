import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Must be set before config.ts (imported transitively by the router below)
// parses process.env — vi.hoisted for the same reason as
// revenuecat-webhook.integration.test.ts.
vi.hoisted(() => {
  process.env['RAZORPAY_WEBHOOK_SECRET'] = 'it-rzp-webhook-secret';
});

// Zoho has no sandbox — never let a test reach the real client.
vi.mock('../../lib/zoho-books', () => ({ syncRevenueToZoho: vi.fn() }));
// Lifter-session handlers are covered elsewhere; here they only need to be
// observable so the test can prove plan-order payments don't reach them and
// session payments don't reach Zoho.
vi.mock('../../services/session-payment', () => ({
  handlePaymentCaptured: vi.fn(),
  handlePaymentFailed: vi.fn(),
}));

import crypto from 'crypto';
import express from 'express';
import request from 'supertest';
import { razorpayWebhookRouter } from '../../routes/webhooks/razorpay';
import { syncRevenueToZoho } from '../../lib/zoho-books';
import { handlePaymentCaptured } from '../../services/session-payment';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

const WEBHOOK_SECRET = 'it-rzp-webhook-secret';
const PLAN_SLUG = 'it-zoho-plan';
const ORDER_ID = 'order_it_zoho_1';

const syncMock = vi.mocked(syncRevenueToZoho);
const sessionCapturedMock = vi.mocked(handlePaymentCaptured);

let pool: import('pg').Pool;
let userId = '';

function buildApp() {
  const app = express();
  app.use('/api/webhooks/razorpay', express.raw({ type: 'application/json' }), razorpayWebhookRouter);
  return app;
}

function capturedEvent(overrides: { orderId?: string; amount?: number; notes?: Record<string, string> } = {}) {
  return {
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_it_zoho_1',
          order_id: overrides.orderId ?? ORDER_ID,
          amount: overrides.amount ?? 200,
          notes: overrides.notes ?? {},
        },
      },
    },
  };
}

function post(body: unknown) {
  // String, not Buffer — see the same note in revenuecat-webhook.integration.test.ts.
  const raw = JSON.stringify(body);
  const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
  return request(buildApp())
    .post('/api/webhooks/razorpay')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', signature)
    .send(raw);
}

async function recordRow() {
  const res = await pool.query(
    `SELECT zoho_invoice_id, zoho_invoice_number, zoho_invoicing_at FROM subscription_records WHERE razorpay_subscription_id = $1`,
    [ORDER_ID],
  );
  return res.rows[0];
}

d('POST /api/webhooks/razorpay — payment.captured plan-order invoicing (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    await pool.query(
      `INSERT INTO plans (slug, display_name, price_inr, billing_period)
       VALUES ($1, 'Rise Test Plan', 2, 'monthly')
       ON CONFLICT (slug) DO UPDATE SET display_name = EXCLUDED.display_name`,
      [PLAN_SLUG],
    );
    const user = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type, plan)
       VALUES ('it-zoho-user', 'it-zoho@x.com', 'Zoho Buyer', 'riser', 'discover')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    userId = user.rows[0].id;
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [userId]);
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, razorpay_subscription_id, provider, status, billing_state)
       VALUES ($1, $2, $3, 'razorpay', 'created', 'KA')`,
      [userId, PLAN_SLUG, ORDER_ID],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [userId]);
      await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
      await pool.query(`DELETE FROM plans WHERE slug = $1`, [PLAN_SLUG]);
      await pool.end();
    }
  });

  it('creates one GST invoice for a captured plan order, using the amount Razorpay captured, and records it', async () => {
    syncMock.mockResolvedValue({ invoiceId: 'inv_1', invoiceNumber: 'INV-000001', emailed: true });

    const res = await post(capturedEvent({ amount: 20000 }));

    expect(res.status).toBe(200);
    expect(syncMock).toHaveBeenCalledTimes(1);
    expect(syncMock).toHaveBeenCalledWith(expect.objectContaining({
      customerName: 'Zoho Buyer',
      customerEmail: 'it-zoho@x.com',
      amountInr: 200, // 20000 paise, not the plan's own price_inr (2)
      description: 'Rise Test Plan',
      billingState: 'KA',
      chargeGst: true,
      emailInvoice: true, // Zoho emails the finished invoice to the buyer
    }));
    expect(await recordRow()).toMatchObject({ zoho_invoice_id: 'inv_1', zoho_invoice_number: 'INV-000001' });
    expect(sessionCapturedMock).not.toHaveBeenCalled();
  });

  it('does not create a second invoice when Razorpay delivers the same event again', async () => {
    syncMock.mockResolvedValue({ invoiceId: 'inv_1', invoiceNumber: 'INV-000001', emailed: true });

    await post(capturedEvent());
    const second = await post(capturedEvent());

    expect(second.status).toBe(200);
    expect(syncMock).toHaveBeenCalledTimes(1);
  });

  it('leaves the row un-invoiced with the claim released when Zoho fails, and a redelivery then succeeds', async () => {
    syncMock.mockResolvedValueOnce(null);

    const first = await post(capturedEvent());
    expect(first.status).toBe(200); // a Zoho failure never changes the webhook's own response
    expect(await recordRow()).toMatchObject({ zoho_invoice_id: null, zoho_invoicing_at: null });

    syncMock.mockResolvedValueOnce({ invoiceId: 'inv_2', invoiceNumber: 'INV-000002', emailed: true });
    await post(capturedEvent());

    expect(syncMock).toHaveBeenCalledTimes(2);
    expect(await recordRow()).toMatchObject({ zoho_invoice_id: 'inv_2' });
  });

  it('acks with 200 and releases the claim when the Zoho client throws', async () => {
    syncMock.mockRejectedValueOnce(new Error('zoho exploded'));

    const res = await post(capturedEvent());

    expect(res.status).toBe(200);
    expect(await recordRow()).toMatchObject({ zoho_invoice_id: null, zoho_invoicing_at: null });
  });

  it('does nothing for an order id that is not a plan order', async () => {
    const res = await post(capturedEvent({ orderId: 'order_someone_else' }));

    expect(res.status).toBe(200);
    expect(syncMock).not.toHaveBeenCalled();
  });

  it('routes a Lifter-session payment to the session handler and never invoices it', async () => {
    const res = await post(capturedEvent({ notes: { session_payment_type: 'session' } }));

    expect(res.status).toBe(200);
    expect(sessionCapturedMock).toHaveBeenCalledWith(ORDER_ID, 'pay_it_zoho_1');
    expect(syncMock).not.toHaveBeenCalled();
  });

  it('respects a fresh invoicing lease but re-takes a stale one', async () => {
    syncMock.mockResolvedValue({ invoiceId: 'inv_3', invoiceNumber: 'INV-000003', emailed: true });

    await pool.query(`UPDATE subscription_records SET zoho_invoicing_at = now() WHERE razorpay_subscription_id = $1`, [ORDER_ID]);
    await post(capturedEvent());
    expect(syncMock).not.toHaveBeenCalled(); // another delivery is mid-flight

    await pool.query(
      `UPDATE subscription_records SET zoho_invoicing_at = now() - interval '10 minutes' WHERE razorpay_subscription_id = $1`,
      [ORDER_ID],
    );
    await post(capturedEvent());
    expect(syncMock).toHaveBeenCalledTimes(1);
    expect(await recordRow()).toMatchObject({ zoho_invoice_id: 'inv_3' });
  });
});
