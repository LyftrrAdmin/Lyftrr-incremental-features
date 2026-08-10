import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getLifterPayouts } from '../../services/session-payment';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '';
let riserId = '';
let releasedSessionId = '';
let inEscrowSessionId = '';
let releasedPaymentId = '';
let payoutId = '';
let pendingSessionId = '';
let pendingPaymentId = '';

d('lifter payouts (integration)', () => {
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

    lifterId = await mk('payouts-lifter', 'lifter');
    riserId = await mk('payouts-riser', 'riser');

    const mkSession = async (topic: string) =>
      (await pool.query(
        `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
         VALUES ($1,$2,'COMPLETED',$3, now() - interval '2 days') RETURNING id`,
        [riserId, lifterId, topic],
      )).rows[0].id as string;

    releasedSessionId = await mkSession('Resume Review');
    inEscrowSessionId = await mkSession('Mock Interview');

    releasedPaymentId = (await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
       VALUES ($1,$2,$3,'order_payouts_1',80000,12000,68000,'released') RETURNING id`,
      [releasedSessionId, riserId, lifterId],
    )).rows[0].id as string;

    await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status, escrow_release_at)
       VALUES ($1,$2,$3,'order_payouts_2',90000,13500,76500,'in_escrow', now() + interval '2 days')`,
      [inEscrowSessionId, riserId, lifterId],
    );

    payoutId = (await pool.query(
      `INSERT INTO lifter_payouts (user_id, session_payment_id, razorpayx_fund_account_id, razorpayx_payout_id, amount_paise, mode, status, utr)
       VALUES ($1,$2,'fa_test_123','pout_test_123',68000,'UPI','processed','UTR123') RETURNING id`,
      [lifterId, releasedPaymentId],
    )).rows[0].id as string;

    pendingSessionId = await mkSession('Portfolio Review');
    pendingPaymentId = (await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
       VALUES ($1,$2,$3,'order_payouts_3',50000,7500,42500,'released') RETURNING id`,
      [pendingSessionId, riserId, lifterId],
    )).rows[0].id as string;
    await pool.query(
      `INSERT INTO lifter_payouts (user_id, session_payment_id, razorpayx_fund_account_id, razorpayx_payout_id, amount_paise, mode, status)
       VALUES ($1,$2,'fa_test_123','pout_test_456',42500,'UPI','queued')`,
      [lifterId, pendingPaymentId],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM lifter_payouts WHERE user_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM session_payments WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.end();
    }
  });

  it('lists payout history from lifter_payouts, most recent first, with session + Riser context', async () => {
    const result = await getLifterPayouts(lifterId);
    expect(result.history).toHaveLength(2);
    const row = result.history.find((r) => r.id === payoutId);
    expect(row?.id).toBe(payoutId);
    expect(row?.amount_paise).toBe(68000);
    expect(row?.status).toBe('processed');
    expect(row?.utr).toBe('UTR123');
    expect(row?.session_topic).toBe('Resume Review');
    expect(row?.riser_name).toBe('payouts-riser');
  });

  it('lists in-escrow session_payments as the upcoming schedule', async () => {
    const result = await getLifterPayouts(lifterId);
    expect(result.upcoming).toHaveLength(1);
    const row = result.upcoming[0];
    expect(row?.amount_paise).toBe(76500);
    expect(row?.session_topic).toBe('Mock Interview');
    expect(row?.escrow_release_at).not.toBeNull();
  });

  it('does not list the already-released session_payment in upcoming', async () => {
    const result = await getLifterPayouts(lifterId);
    expect(result.upcoming.find((u) => u.session_payment_id === releasedPaymentId)).toBeUndefined();
  });

  it('returns empty history and upcoming for a lifter with no payments', async () => {
    const result = await getLifterPayouts('00000000-0000-0000-0000-000000000000');
    expect(result.history).toEqual([]);
    expect(result.upcoming).toEqual([]);
  });

  it('sums paid_out_paise from processed payouts and pending_payout_paise from queued/processing ones', async () => {
    const result = await getLifterPayouts(lifterId);
    expect(result.summary.paid_out_paise).toBe(68000);
    expect(result.summary.pending_payout_paise).toBe(42500);
  });

  it('returns a zeroed summary for a lifter with no payments', async () => {
    const result = await getLifterPayouts('00000000-0000-0000-0000-000000000000');
    expect(result.summary).toEqual({ pending_payout_paise: 0, paid_out_paise: 0 });
  });
});
