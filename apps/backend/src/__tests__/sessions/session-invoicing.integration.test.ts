import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Zoho has no sandbox — never let a test reach the real client.
vi.mock('../../lib/zoho-books', () => ({ syncRevenueToZoho: vi.fn() }));
// handlePaymentCaptured also enqueues the receipt email; nothing here needs Redis.
vi.mock('../../workers/transactional-email.queue', () => ({ enqueueTransactionalEmail: vi.fn() }));

import { invoiceSessionPayment } from '../../services/session-invoicing';
import { handlePaymentCaptured } from '../../services/session-payment';
import { syncRevenueToZoho } from '../../lib/zoho-books';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

const syncMock = vi.mocked(syncRevenueToZoho);
const ORDER_ID = 'order_it_sinv_1';
const PAYMENT_ID = 'pay_it_sinv_1';
const OK = { invoiceId: 'inv_s1', invoiceNumber: 'INV-S-000001', emailed: true };

let pool: import('pg').Pool;
let riserId = '';
let lifterId = '';
let sessionId = '';
let sessionPaymentId = '';

async function row() {
  const res = await pool.query(
    `SELECT status, zoho_invoice_id, zoho_invoice_number, zoho_invoicing_at FROM session_payments WHERE id = $1`,
    [sessionPaymentId],
  );
  return res.rows[0];
}

const input = () => ({ sessionPaymentId, razorpayOrderId: ORDER_ID, razorpayPaymentId: PAYMENT_ID });

d('session-invoicing (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const riser = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type, plan)
       VALUES ('it-sinv-riser', 'it-sinv-riser@x.com', 'Sess Riser', 'riser', 'discover')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    const lifter = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type, plan)
       VALUES ('it-sinv-lifter', 'it-sinv-lifter@x.com', 'Sess Lifter', 'lifter', 'discover')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    riserId = riser.rows[0].id;
    lifterId = lifter.rows[0].id;
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await pool.query(`DELETE FROM session_payments WHERE riser_id = $1`, [riserId]);
    await pool.query(`DELETE FROM sessions WHERE riser_id = $1`, [riserId]);
    const s = await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, topic) VALUES ($1, $2, 'Career switch') RETURNING id`,
      [riserId, lifterId],
    );
    sessionId = s.rows[0].id;
    const sp = await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
       VALUES ($1, $2, $3, $4, 11800, 1770, 10030, 'created') RETURNING id`,
      [sessionId, riserId, lifterId, ORDER_ID],
    );
    sessionPaymentId = sp.rows[0].id;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM session_payments WHERE riser_id = $1`, [riserId]);
      await pool.query(`DELETE FROM sessions WHERE riser_id = $1`, [riserId]);
      await pool.query(`DELETE FROM users WHERE id IN ($1, $2)`, [riserId, lifterId]);
      await pool.end();
    }
  });

  it('invoices the Riser for the full amount paid, asks Zoho to email it, and records the invoice', async () => {
    syncMock.mockResolvedValue(OK);

    expect(await invoiceSessionPayment(input())).toBe('invoiced');

    expect(syncMock).toHaveBeenCalledTimes(1);
    expect(syncMock).toHaveBeenCalledWith(expect.objectContaining({
      customerName: 'Sess Riser',
      customerEmail: 'it-sinv-riser@x.com',
      amountInr: 118, // the whole 11800 paise the Riser paid, platform fee included
      description: 'Lyftrr mentoring session — Career switch with Sess Lifter',
      lineItemName: 'Lyftrr Mentoring Session',
      chargeGst: true,
      emailInvoice: true,
    }));
    // No billing state is collected at session checkout yet, so none is sent.
    expect(syncMock.mock.calls[0]?.[0]).not.toHaveProperty('billingState');
    expect(await row()).toMatchObject({ zoho_invoice_id: 'inv_s1', zoho_invoice_number: 'INV-S-000001' });
  });

  it('does not create a second invoice on a repeated call', async () => {
    syncMock.mockResolvedValue(OK);

    await invoiceSessionPayment(input());
    expect(await invoiceSessionPayment(input())).toBe('already_invoiced_or_in_progress');

    expect(syncMock).toHaveBeenCalledTimes(1);
  });

  it('releases the claim when Zoho fails, and a later call succeeds', async () => {
    syncMock.mockResolvedValueOnce(null);

    expect(await invoiceSessionPayment(input())).toBe('zoho_skipped_or_failed');
    expect(await row()).toMatchObject({ zoho_invoice_id: null, zoho_invoicing_at: null });

    syncMock.mockResolvedValueOnce(OK);
    expect(await invoiceSessionPayment(input())).toBe('invoiced');
    expect(syncMock).toHaveBeenCalledTimes(2);
  });

  it('never throws when the Zoho client throws, and releases the claim', async () => {
    syncMock.mockRejectedValueOnce(new Error('zoho exploded'));

    expect(await invoiceSessionPayment(input())).toBe('error');
    expect(await row()).toMatchObject({ zoho_invoice_id: null, zoho_invoicing_at: null });
  });

  it('reports not_found for an unknown session payment', async () => {
    const outcome = await invoiceSessionPayment({ ...input(), sessionPaymentId: '00000000-0000-4000-8000-000000000000' });

    expect(outcome).toBe('not_found');
    expect(syncMock).not.toHaveBeenCalled();
  });

  it('respects a fresh lease but re-takes a stale one', async () => {
    syncMock.mockResolvedValue(OK);

    await pool.query(`UPDATE session_payments SET zoho_invoicing_at = now() WHERE id = $1`, [sessionPaymentId]);
    expect(await invoiceSessionPayment(input())).toBe('already_invoiced_or_in_progress');
    expect(syncMock).not.toHaveBeenCalled();

    await pool.query(`UPDATE session_payments SET zoho_invoicing_at = now() - interval '10 minutes' WHERE id = $1`, [sessionPaymentId]);
    expect(await invoiceSessionPayment(input())).toBe('invoiced');
    expect(syncMock).toHaveBeenCalledTimes(1);
  });

  it('is triggered by handlePaymentCaptured when the payment is recorded, and only once', async () => {
    syncMock.mockResolvedValue(OK);

    await handlePaymentCaptured(ORDER_ID, PAYMENT_ID);
    // The browser verify call and the webhook can both fire it; the second is a no-op.
    await handlePaymentCaptured(ORDER_ID, PAYMENT_ID);

    expect(syncMock).toHaveBeenCalledTimes(1);
    expect(await row()).toMatchObject({ status: 'paid', zoho_invoice_id: 'inv_s1' });
  });
});
