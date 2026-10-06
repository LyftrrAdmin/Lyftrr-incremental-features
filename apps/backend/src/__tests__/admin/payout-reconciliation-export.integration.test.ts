import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

// The admin check verifies a real Clerk token, which a test cannot mint — replace
// only that dependency (like mocking Zoho); the route, query and workbook run for real.
vi.mock('../../lib/require-admin', () => ({
  requireAdminUser: vi.fn(async (req: import('express').Request, res: import('express').Response) => {
    if (req.headers['x-test-admin'] !== 'yes') {
      res.status(403).json({ error: 'forbidden' });
      return null;
    }
    return { id: '00000000-0000-4000-8000-000000000000' };
  }),
}));

import express from 'express';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { adminSessionPaymentsRouter, buildReconciliationExport } from '../../routes/admin/session-payments';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

const ORDER_PREFIX = 'order_it_recon_';
let pool: import('pg').Pool;
let riserId = '';
let lifterId = '';

async function addPayment(n: number, status: string, amountPaise: number) {
  const session = await pool.query(
    `INSERT INTO sessions (riser_id, lifter_id, topic) VALUES ($1, $2, $3) RETURNING id`,
    [riserId, lifterId, `Recon topic ${n}`],
  );
  await pool.query(
    `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [session.rows[0].id, riserId, lifterId, `${ORDER_PREFIX}${n}`, amountPaise, amountPaise * 0.15, amountPaise * 0.85, status],
  );
}

async function clean() {
  await pool.query(`DELETE FROM session_payments WHERE razorpay_order_id LIKE $1`, [`${ORDER_PREFIX}%`]);
  await pool.query(`DELETE FROM sessions WHERE riser_id = $1`, [riserId]);
}

d('buildReconciliationExport (integration)', () => {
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
    riserId = await mk('it-recon-riser', 'riser');
    lifterId = await mk('it-recon-lifter', 'lifter');
    await pool.query(
      `INSERT INTO profiles (user_id, "current_role", current_company) VALUES ($1,'Engineer','BigCo')
       ON CONFLICT (user_id) DO NOTHING`,
      [lifterId],
    );
  });

  beforeEach(clean);
  afterAll(async () => {
    if (pool) {
      await clean();
      await pool.end();
    }
  });

  it('writes the filter banner, the 17 headers and one row per matching payment', async () => {
    await addPayment(1, 'in_escrow', 100_000);
    await addPayment(2, 'released', 50_000);

    const { workbook, filenameSuffix } = await buildReconciliationExport({ search: 'it-recon-riser' });
    const sheet = workbook.getWorksheet('Session Payment Reconciliation');
    expect(sheet).toBeDefined();

    expect(filenameSuffix).toBe('filtered');
    expect(String(sheet?.getRow(1).getCell(1).value)).toContain('search="it-recon-riser"');
    expect((sheet?.getRow(2).values as string[]).slice(1)).toEqual([
      'Session Payment ID', 'Session Topic', 'Riser Name', 'Riser Email', 'Lifter Name', 'Lifter Email',
      'Gross Amount (INR)', 'Platform Fee (INR)', 'Platform Fee GST (INR)', 'Lifter Payout (INR)',
      'Session Status', 'Payout Status', 'Payout Channel', 'Payout Reference (UTR)', 'Escrow Due', 'Created At',
      'RazorpayX Contact ID',
    ]);
    expect(sheet?.rowCount).toBe(4); // banner + header + 2 payments
  });

  it('exports amounts in rupees and marks a payment with no payout yet as PENDING OUTBOUND', async () => {
    await addPayment(1, 'in_escrow', 100_000);

    const { workbook } = await buildReconciliationExport({ search: 'it-recon-riser', status: 'in_escrow' });
    const row = workbook.getWorksheet('Session Payment Reconciliation')?.getRow(3).values as unknown[];

    expect(row[7]).toBe(1000); // gross, paise -> INR
    expect(row[10]).toBe(850); // lifter payout
    expect(row[11]).toBe('in_escrow');
    expect(row[12]).toBe('PENDING OUTBOUND');
  });

  it("adds the Lifter's RazorpayX contact id as the last column, and leaves it blank when they have none", async () => {
    await addPayment(1, 'in_escrow', 100_000);
    const contactId = 'cont_ITRecon0001';

    await pool.query(`UPDATE profiles SET razorpayx_contact_id = $1 WHERE user_id = $2`, [contactId, lifterId]);
    let { workbook } = await buildReconciliationExport({ search: 'it-recon-riser' });
    let row = workbook.getWorksheet('Session Payment Reconciliation')?.getRow(3).values as unknown[];
    expect(row[17]).toBe(contactId);

    await pool.query(`UPDATE profiles SET razorpayx_contact_id = NULL WHERE user_id = $1`, [lifterId]);
    ({ workbook } = await buildReconciliationExport({ search: 'it-recon-riser' }));
    row = workbook.getWorksheet('Session Payment Reconciliation')?.getRow(3).values as unknown[];
    expect(row[17]).toBe('');
  });

  it('filters by status, and says so in the banner', async () => {
    await addPayment(1, 'in_escrow', 100_000);
    await addPayment(2, 'released', 50_000);

    const { workbook } = await buildReconciliationExport({ search: 'it-recon-riser', status: 'released' });
    const sheet = workbook.getWorksheet('Session Payment Reconciliation');

    expect(String(sheet?.getRow(1).getCell(1).value)).toContain('status=released');
    expect(sheet?.rowCount).toBe(3);
    expect((sheet?.getRow(3).values as unknown[])[11]).toBe('released');
  });

  it('includes every match beyond one 200-row page', async () => {
    for (let n = 1; n <= 205; n++) await addPayment(n, 'paid', 10_000);

    const { workbook, rowCount } = await buildReconciliationExport({ search: 'it-recon-riser' });

    expect(rowCount).toBe(205);
    expect(workbook.getWorksheet('Session Payment Reconciliation')?.rowCount).toBe(207);
  }, 60_000);

  describe('GET /export (the real route)', () => {
    const app = () => {
      const a = express();
      a.use('/api/admin/session-payments', adminSessionPaymentsRouter);
      return a;
    };
    const download = (query: string) =>
      request(app())
        .get(`/api/admin/session-payments/export${query}`)
        .set('x-test-admin', 'yes')
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });

    it('streams a real .xlsx with the download headers and the same content as the function', async () => {
      await addPayment(1, 'in_escrow', 100_000);
      await pool.query(`UPDATE profiles SET razorpayx_contact_id = 'cont_ITRoute0001' WHERE user_id = $1`, [lifterId]);

      const res = await download('?search=it-recon-riser&status=in_escrow');

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="session-payment-reconciliation-filtered-\d{4}-\d{2}-\d{2}\.xlsx"$/,
      );

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as unknown as ExcelJS.Buffer);
      const sheet = wb.getWorksheet('Session Payment Reconciliation');
      expect(String(sheet?.getRow(1).getCell(1).value)).toContain('status=in_escrow');
      const row = sheet?.getRow(3).values as unknown[];
      expect(row[7]).toBe(1000);
      expect(row[11]).toBe('in_escrow');
      expect(row[17]).toBe('cont_ITRoute0001');
    });

    it('refuses a non-admin, and rejects an invalid filter', async () => {
      expect((await request(app()).get('/api/admin/session-payments/export')).status).toBe(403);

      const bad = await request(app()).get('/api/admin/session-payments/export?status=nonsense').set('x-test-admin', 'yes');
      expect(bad.status).toBe(400);
      expect(bad.body.error).toBe('invalid_query');
    });

    it('lists the same rows as JSON, now with the contact id, for the admin page', async () => {
      await addPayment(1, 'in_escrow', 100_000);
      await pool.query(`UPDATE profiles SET razorpayx_contact_id = 'cont_ITRoute0001' WHERE user_id = $1`, [lifterId]);

      const res = await request(app()).get('/api/admin/session-payments?search=it-recon-riser').set('x-test-admin', 'yes');

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.session_payments[0].razorpayx_contact_id).toBe('cont_ITRoute0001');
    });
  });
});
