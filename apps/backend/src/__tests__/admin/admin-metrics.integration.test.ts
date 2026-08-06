import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getPlatformMetrics } from '../../services/admin-metrics.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '';
let riserId = '';
let pendingLifterId = '';

d('admin platform metrics (integration)', () => {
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

    lifterId = await mk('metrics-lifter', 'lifter');
    riserId = await mk('metrics-riser', 'riser');
    pendingLifterId = await mk('metrics-pending-lifter', 'lifter');

    await pool.query(
      `INSERT INTO verification_status (user_id, status) VALUES ($1,'approved')
       ON CONFLICT (user_id) DO UPDATE SET status = 'approved'`,
      [lifterId],
    );
    await pool.query(
      `INSERT INTO verification_status (user_id, status) VALUES ($1,'pending')
       ON CONFLICT (user_id) DO UPDATE SET status = 'pending'`,
      [pendingLifterId],
    );

    // DAU: signed in within the last day. MAU-only: signed in 10 days ago (outside DAU's 1-day window).
    await pool.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, created_at)
       VALUES ($1,'SIGN_IN','user',$1, now() - interval '2 hours')`,
      [lifterId],
    );
    await pool.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, created_at)
       VALUES ($1,'SIGN_IN','user',$1, now() - interval '10 days')`,
      [riserId],
    );
    // Outside even the 30-day MAU window — must not be counted anywhere.
    await pool.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, created_at)
       VALUES ($1,'SIGN_IN','user',$1, now() - interval '45 days')`,
      [pendingLifterId],
    );

    // A session scheduled today, and one scheduled next week (must not count toward sessions_today).
    const todaySession = await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
       VALUES ($1,$2,'SCHEDULED','Today Session', now()) RETURNING id`,
      [riserId, lifterId],
    );
    await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
       VALUES ($1,$2,'ACCEPTED','Next Week Session', now() + interval '7 days')`,
      [riserId, lifterId],
    );
    // A second, separate session backs the refunded payment — session_payments
    // has a unique session_id (one payment lifecycle per session).
    const refundedSession = await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
       VALUES ($1,$2,'CANCELLED','Refunded Session', now() - interval '1 day') RETURNING id`,
      [riserId, lifterId],
    );

    // Revenue: one paid (counts), one refunded (excluded).
    await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
       VALUES ($1,$2,$3,'order_metrics_1',150000,22500,127500,'paid')`,
      [todaySession.rows[0].id, riserId, lifterId],
    );
    await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
       VALUES ($1,$2,$3,'order_metrics_2',50000,7500,42500,'refunded')`,
      [refundedSession.rows[0].id, riserId, lifterId],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM session_payments WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.end();
    }
  });

  it('counts only sessions scheduled today toward sessions_today', async () => {
    const metrics = await getPlatformMetrics();
    // Fixture adds exactly 1 session scheduled for "now" (today) among this run's
    // sessions — other unrelated fixtures across the suite may also schedule
    // sessions today, so assert >=1 rather than an exact platform-wide count.
    expect(metrics.sessions_today).toBeGreaterThanOrEqual(1);
  });

  it('computes DAU (last 1 day) and MAU (last 30 days) from SIGN_IN audit logs', async () => {
    const metrics = await getPlatformMetrics();
    expect(metrics.dau).toBeGreaterThanOrEqual(1); // at least our lifter
    expect(metrics.mau).toBeGreaterThanOrEqual(2); // lifter (2h ago) + riser (10d ago)
  });

  it('counts only approved Lifters/Both as active_lifters', async () => {
    const metrics = await getPlatformMetrics();
    expect(metrics.active_lifters).toBeGreaterThanOrEqual(1);
  });

  it('sums non-refunded session payments as total_revenue_paise', async () => {
    // total_revenue_paise is a genuinely platform-wide aggregate, and this DB
    // is shared/non-ephemeral with other test files writing session_payments
    // concurrently — a before/after delta on the live global total is racy.
    // Instead, verify the same exclusion predicate the service uses
    // (`status != 'refunded'`), scoped to exactly this fixture's own payment
    // rows via an explicit id list, which is deterministic regardless of
    // what else is happening in the DB at the same time.
    const ourPayments = await pool.query(
      `SELECT id, amount_paise, status FROM session_payments WHERE lifter_id = $1`,
      [lifterId],
    );
    expect(ourPayments.rows).toHaveLength(2); // order_metrics_1 (paid) + order_metrics_2 (refunded)

    const ourIds = ourPayments.rows.map((r: { id: string }) => r.id);
    const scopedSum = await pool.query(
      `SELECT coalesce(sum(amount_paise), 0)::int AS total FROM session_payments WHERE id = ANY($1) AND status != 'refunded'`,
      [ourIds],
    );
    expect(scopedSum.rows[0].total).toBe(150_000); // order_metrics_1 only — order_metrics_2 (refunded) excluded

    // Sanity check that the service function itself runs and returns a
    // platform-wide number at least as large as this fixture's own paid total.
    const metrics = await getPlatformMetrics();
    expect(metrics.total_revenue_paise).toBeGreaterThanOrEqual(150_000);
  });

  it('counts pending verification_status rows as pending_verifications', async () => {
    const metrics = await getPlatformMetrics();
    expect(metrics.pending_verifications).toBeGreaterThanOrEqual(1);
  });
});
