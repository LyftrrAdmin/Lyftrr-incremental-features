import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getLifterEarnings } from '../../services/sessions.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '';
let riserId = '';
let inEscrowSessionId = '';
let releasedSessionId = '';
let refundedSessionId = '';

d('lifter earnings (integration)', () => {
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

    lifterId = await mk('earnings-lifter', 'lifter');
    riserId = await mk('earnings-riser', 'riser');

    // Three separate sessions — session_payments has a unique session_id, one
    // payment lifecycle per session.
    const mkSession = async (topic: string, daysAgo: number) =>
      (await pool.query(
        `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
         VALUES ($1,$2,'COMPLETED',$3, now() - interval '${daysAgo} days') RETURNING id`,
        [riserId, lifterId, topic],
      )).rows[0].id as string;

    inEscrowSessionId = await mkSession('Mock Interview', 1);
    releasedSessionId = await mkSession('Resume Review', 1);
    refundedSessionId = await mkSession('Cancelled Session', 1);

    // In escrow, created this month.
    await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status, created_at)
       VALUES ($1,$2,$3,'order_earnings_1',100000,15000,85000,'in_escrow', date_trunc('month', now()) + interval '1 day')`,
      [inEscrowSessionId, riserId, lifterId],
    );
    // Released, created two months ago — must not count toward the current-month bucket.
    await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status, created_at)
       VALUES ($1,$2,$3,'order_earnings_2',70000,10000,60000,'released', date_trunc('month', now()) - interval '2 months')`,
      [releasedSessionId, riserId, lifterId],
    );
    // Refunded — must not count toward any earned bucket.
    await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status, created_at)
       VALUES ($1,$2,$3,'order_earnings_3',50000,7500,42500,'refunded', now())`,
      [refundedSessionId, riserId, lifterId],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM session_payments WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.end();
    }
  });

  it('sums total_earned_paise across in_escrow + released, excluding refunded', async () => {
    const result = await getLifterEarnings(lifterId);
    expect(result.summary.total_earned_paise).toBe(85000 + 60000);
  });

  it('splits in_escrow_paise and released_paise correctly', async () => {
    const result = await getLifterEarnings(lifterId);
    expect(result.summary.in_escrow_paise).toBe(85000);
    expect(result.summary.released_paise).toBe(60000);
  });

  it('scopes current_month_earned_paise to payments created this calendar month', async () => {
    const result = await getLifterEarnings(lifterId);
    // Only the in-escrow payment was created this month — the released one is
    // backdated two months, and the refunded one isn't an "earned" status.
    expect(result.summary.current_month_earned_paise).toBe(85000);
  });

  it('includes gross amount, platform fee, and the paying Riser identity per session', async () => {
    const result = await getLifterEarnings(lifterId);
    const row = result.sessions.find((s) => s.session_id === inEscrowSessionId);
    expect(row).toBeDefined();
    expect(row?.amount_paise).toBe(100000);
    expect(row?.platform_fee_paise).toBe(15000);
    expect(row?.lifter_payout_paise).toBe(85000);
    expect(row?.riser_id).toBe(riserId);
    expect(row?.session_topic).toBe('Mock Interview');
  });

  it('still lists refunded sessions in the breakdown even though excluded from earned totals', async () => {
    const result = await getLifterEarnings(lifterId);
    const refunded = result.sessions.find((s) => s.session_id === refundedSessionId);
    expect(refunded?.status).toBe('refunded');
  });

  it('returns a 6-entry monthly_snapshot, bucketing earned amounts by the payment\'s created_at month', async () => {
    const result = await getLifterEarnings(lifterId);
    expect(result.monthly_snapshot).toHaveLength(6);
    const currentMonthBucket = result.monthly_snapshot[5]!;
    const twoMonthsAgoBucket = result.monthly_snapshot[3]!;
    expect(currentMonthBucket.total_earned_paise).toBe(85000);
    expect(twoMonthsAgoBucket.total_earned_paise).toBe(60000);
  });

  it('returns zeroed summary and an empty session list for a lifter with no payments', async () => {
    const result = await getLifterEarnings('00000000-0000-0000-0000-000000000000');
    expect(result.sessions).toEqual([]);
    expect(result.summary).toEqual({
      total_earned_paise: 0,
      in_escrow_paise: 0,
      released_paise: 0,
      current_month_earned_paise: 0,
    });
  });
});
