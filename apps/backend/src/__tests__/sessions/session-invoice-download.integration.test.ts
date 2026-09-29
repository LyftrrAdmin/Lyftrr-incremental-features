import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Zoho has no sandbox — never let a test reach the real client.
vi.mock('../../lib/zoho-books', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/zoho-books')>()),
  fetchInvoicePdf: vi.fn(),
}));

import { resolveSessionInvoice, InvoiceNotAvailableError } from '../../services/session-invoice.service';
import { SessionForbiddenError } from '../../services/sessions.service';
import { fetchInvoicePdf, ZohoUnavailableError } from '../../lib/zoho-books';
import { INVOICE_MESSAGE } from '../../lib/invoice-response';
import type { TrajectoryAuthContext } from '../../middleware/trajectory-auth';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

const fetchMock = vi.mocked(fetchInvoicePdf);
const PDF = Buffer.from('%PDF-1.4 zoho');

let pool: import('pg').Pool;
let riserId = '';
let lifterId = '';
let strangerId = '';
let sessionId = '';

const ctx = (userId: string, userType: 'riser' | 'lifter' = 'riser'): TrajectoryAuthContext =>
  ({ userId, clerkId: `clerk-${userId}`, plan: 'accelerate', userType });

async function setPayment(status: string, zohoInvoiceId: string | null) {
  await pool.query(`DELETE FROM session_payments WHERE session_id = $1`, [sessionId]);
  await pool.query(
    `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status, zoho_invoice_id)
     VALUES ($1, $2, $3, 'order_it_sdl_1', 11800, 1770, 10030, $4, $5)`,
    [sessionId, riserId, lifterId, status, zohoInvoiceId],
  );
}

d('session invoice download (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    // Upsert, not delete-on-teardown: users can't be cleanly removed between runs (DRIFT-003).
    const mk = async (clerk: string, type: string) =>
      (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4)
         ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
        [clerk, `${clerk}@x.com`, clerk, type],
      )).rows[0].id as string;
    riserId = await mk('it-sdl-riser', 'riser');
    lifterId = await mk('it-sdl-lifter', 'lifter');
    strangerId = await mk('it-sdl-stranger', 'riser');
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await pool.query(`DELETE FROM session_payments WHERE riser_id = $1`, [riserId]);
    await pool.query(`DELETE FROM sessions WHERE riser_id = $1`, [riserId]);
    sessionId = (await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, topic) VALUES ($1, $2, 'Career switch') RETURNING id`,
      [riserId, lifterId],
    )).rows[0].id;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM session_payments WHERE riser_id = $1`, [riserId]);
      await pool.query(`DELETE FROM sessions WHERE riser_id = $1`, [riserId]);
      await pool.end();
    }
  });

  it("gives the Riser the Zoho invoice's PDF", async () => {
    await setPayment('paid', 'zoho_inv_1');
    fetchMock.mockResolvedValue(PDF);

    const out = await resolveSessionInvoice(ctx(riserId), sessionId);

    expect(out).toEqual({ kind: 'zoho', pdf: PDF });
    expect(fetchMock).toHaveBeenCalledWith('zoho_inv_1');
  });

  it('gives the Lifter the platform session PDF, never the Riser’s Zoho tax invoice', async () => {
    await setPayment('paid', 'zoho_inv_1');

    const out = await resolveSessionInvoice(ctx(lifterId, 'lifter'), sessionId);

    expect(out.kind).toBe('legacy');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('409s (still generating) for a paid session whose Zoho invoice does not exist yet — no stand-in PDF', async () => {
    await setPayment('paid', null);

    const err = await resolveSessionInvoice(ctx(riserId), sessionId).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(InvoiceNotAvailableError);
    expect((err as InvoiceNotAvailableError).userMessage).toBe(INVOICE_MESSAGE.pending);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('409s (no payment) when no payment has been captured, for the Riser and the Lifter alike', async () => {
    await setPayment('created', null);

    for (const c of [ctx(riserId), ctx(lifterId, 'lifter')]) {
      const err = await resolveSessionInvoice(c, sessionId).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(InvoiceNotAvailableError);
      expect((err as InvoiceNotAvailableError).userMessage).toBe(INVOICE_MESSAGE.noPayment);
    }
  });

  it('rejects a user who is not a participant', async () => {
    await setPayment('paid', 'zoho_inv_1');

    await expect(resolveSessionInvoice(ctx(strangerId), sessionId)).rejects.toBeInstanceOf(SessionForbiddenError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('propagates ZohoUnavailableError when Zoho cannot serve an invoice that exists', async () => {
    await setPayment('paid', 'zoho_inv_1');
    fetchMock.mockRejectedValue(new ZohoUnavailableError('status 500'));

    await expect(resolveSessionInvoice(ctx(riserId), sessionId)).rejects.toBeInstanceOf(ZohoUnavailableError);
  });
});
