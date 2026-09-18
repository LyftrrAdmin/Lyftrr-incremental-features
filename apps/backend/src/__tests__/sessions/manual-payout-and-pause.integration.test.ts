import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { releaseEscrow, markManualPayout, RazorpayXPayoutsPausedError } from '../../services/session-payment';
import { config } from '../../config';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '';
let riserId = '';
let inEscrowPaymentId = '';
let alreadyReleasedPaymentId = '';

function expectedInclusiveGst(platformFeePaise: number): number {
  const rate = config.GST_RATE_PERCENT;
  return Math.round((platformFeePaise * rate) / (100 + rate));
}

d('releaseEscrow pause + markManualPayout (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const mk = async (clerk: string, type: string) =>
      (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4)
         ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
        [clerk, `${clerk}@x.com`, clerk, type],
      )).rows[0].id as string;

    lifterId = await mk('manual-payout-lifter', 'lifter');
    riserId = await mk('manual-payout-riser', 'riser');

    const mkSession = async (topic: string) =>
      (await pool.query(
        `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
         VALUES ($1,$2,'COMPLETED',$3, now() - interval '2 days') RETURNING id`,
        [riserId, lifterId, topic],
      )).rows[0].id as string;

    const inEscrowSessionId = await mkSession('Resume Review (manual payout test)');
    inEscrowPaymentId = (await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
       VALUES ($1,$2,$3,'order_manual_1',100000,15000,85000,'in_escrow') RETURNING id`,
      [inEscrowSessionId, riserId, lifterId],
    )).rows[0].id as string;

    const releasedSessionId = await mkSession('Already Released (manual payout test)');
    alreadyReleasedPaymentId = (await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
       VALUES ($1,$2,$3,'order_manual_2',50000,7500,42500,'released') RETURNING id`,
      [releasedSessionId, riserId, lifterId],
    )).rows[0].id as string;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM lifter_payouts WHERE user_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM session_payments WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.end();
    }
  });

  it('releaseEscrow refuses to run while RAZORPAYX_PAYOUTS_PAUSED is on (the default)', async () => {
    expect(config.RAZORPAYX_PAYOUTS_PAUSED).toBe(true);
    await expect(releaseEscrow(inEscrowPaymentId)).rejects.toBeInstanceOf(RazorpayXPayoutsPausedError);

    const row = (await pool.query(`SELECT status FROM session_payments WHERE id = $1`, [inEscrowPaymentId])).rows[0];
    expect(row.status).toBe('in_escrow');
  });

  it('markManualPayout rejects an unknown session_payment_id', async () => {
    await expect(
      markManualPayout('00000000-0000-0000-0000-000000000000', riserId, 'UTR000'),
    ).rejects.toThrow('session_payment_not_found');
  });

  it('markManualPayout rejects a session_payment that is not in a payable state', async () => {
    await expect(
      markManualPayout(alreadyReleasedPaymentId, riserId, 'UTR001'),
    ).rejects.toThrow('payment_not_payable');
  });

  it('markManualPayout settles a payable session_payment: flips to released, records the GST-backed-out fee, and marks the payout manual', async () => {
    await markManualPayout(inEscrowPaymentId, riserId, 'UTR-MANUAL-1', 'paid via NEFT');

    const sp = (
      await pool.query(
        `SELECT status, platform_fee_gst_paise, platform_fee_paise FROM session_payments WHERE id = $1`,
        [inEscrowPaymentId],
      )
    ).rows[0];
    expect(sp.status).toBe('released');
    expect(sp.platform_fee_gst_paise).toBe(expectedInclusiveGst(sp.platform_fee_paise));

    const lp = (
      await pool.query(
        `SELECT status, mode, utr, razorpayx_fund_account_id, razorpayx_payout_id, amount_paise
         FROM lifter_payouts WHERE session_payment_id = $1`,
        [inEscrowPaymentId],
      )
    ).rows[0];
    expect(lp.status).toBe('manual');
    expect(lp.mode).toBe('manual');
    expect(lp.utr).toBe('UTR-MANUAL-1');
    expect(lp.razorpayx_fund_account_id).toBeNull();
    expect(lp.razorpayx_payout_id).toBeNull();
    expect(lp.amount_paise).toBe(85000);

    // A double-attempt on the now-'released' payment must be rejected, not
    // silently re-applied — same guard as releaseEscrow.
    await expect(
      markManualPayout(inEscrowPaymentId, riserId, 'UTR-MANUAL-2'),
    ).rejects.toThrow('payment_not_payable');
  });
});
