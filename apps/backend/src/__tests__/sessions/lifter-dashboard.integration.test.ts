import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getLifterDashboardSummary } from '../../services/sessions.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '';
let riserAId = '';
let riserBId = '';
let riserCId = '';

function nextUtcDateStrForWeekday(targetUtcDay: number, minDaysAhead: number): string {
  const now = new Date();
  const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  dt.setUTCDate(dt.getUTCDate() + minDaysAhead);
  while (dt.getUTCDay() !== targetUtcDay) dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

d('lifter dashboard summary (integration)', () => {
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

    lifterId = await mk('dash-lifter', 'lifter');
    riserAId = await mk('dash-riserA', 'riser'); // 2 completed sessions -> "returning"
    riserBId = await mk('dash-riserB', 'riser'); // 1 completed session -> not returning
    riserCId = await mk('dash-riserC', 'riser'); // 1 pending request only

    // riserA: 2 completed sessions (returning riser), each with a payment + a 5-star riser review.
    for (let i = 0; i < 2; i++) {
      const { rows } = await pool.query(
        `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
         VALUES ($1,$2,'COMPLETED','Mock Interview', now() - interval '${i + 1} days') RETURNING id`,
        [riserAId, lifterId],
      );
      const sessionId = rows[0].id;
      await pool.query(
        `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
         VALUES ($1,$2,$3,$4,100000,15000,85000,'released')`,
        [sessionId, riserAId, lifterId, `order_dash_${sessionId}`],
      );
      await pool.query(
        `INSERT INTO session_feedback (session_id, author_id, subject_id, author_role, rating)
         VALUES ($1,$2,$3,'riser',5)`,
        [sessionId, riserAId, lifterId],
      );
    }

    // riserB: 1 completed session (not returning), payment only, no feedback.
    const riserBSession = await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
       VALUES ($1,$2,'COMPLETED','Resume Review', now() - interval '3 days') RETURNING id`,
      [riserBId, lifterId],
    );
    await pool.query(
      `INSERT INTO session_payments (session_id, riser_id, lifter_id, razorpay_order_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
       VALUES ($1,$2,$3,$4,50000,7500,42500,'released')`,
      [riserBSession.rows[0].id, riserBId, lifterId, `order_dash_${riserBSession.rows[0].id}`],
    );

    // riserC: 1 pending request (not counted in impact metrics, but in pending_request_count).
    await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
       VALUES ($1,$2,'PENDING','Career Guidance',$3)`,
      [riserCId, lifterId, `${nextUtcDateStrForWeekday(1, 14)} 10:00:00`],
    );

    // One upcoming ACCEPTED session for riserA.
    await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
       VALUES ($1,$2,'ACCEPTED','Follow-up Session',$3)`,
      [riserAId, lifterId, `${nextUtcDateStrForWeekday(3, 14)} 15:00:00`],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM session_feedback WHERE subject_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM session_payments WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.end();
    }
  });

  it('computes lives_impacted, return_rate_pct, value_created_paise, and avg_rating', async () => {
    const summary = await getLifterDashboardSummary(lifterId);
    // 2 distinct risers with a completed session (riserA, riserB) — riserC (pending only) doesn't count.
    expect(summary.impact.lives_impacted).toBe(2);
    // riserA rebooked (2 completed), riserB didn't (1) -> 1/2 = 50%.
    expect(summary.impact.return_rate_pct).toBe(50);
    // 2 * 100000 (riserA) + 1 * 50000 (riserB) = 250000 paise gross.
    expect(summary.impact.value_created_paise).toBe(250_000);
    expect(summary.impact.avg_rating).toBe(5);
  });

  it('counts pending requests and lists upcoming/recent-completed sessions', async () => {
    const summary = await getLifterDashboardSummary(lifterId);
    expect(summary.pending_request_count).toBe(1);
    expect(summary.upcoming_sessions).toHaveLength(1);
    expect(summary.upcoming_sessions[0]!.topic).toBe('Follow-up Session');
    // 2 completed sessions for riserA + 1 for riserB = 3 total.
    expect(summary.recent_completed_sessions).toHaveLength(3);
    expect(summary.recent_completed_sessions.map((s) => s.topic)).toContain('Mock Interview');
    expect(summary.recent_completed_sessions.map((s) => s.topic)).toContain('Resume Review');
  });

  it('returns zeroed impact metrics for a lifter with no sessions at all', async () => {
    const summary = await getLifterDashboardSummary('00000000-0000-0000-0000-000000000000');
    expect(summary.impact.lives_impacted).toBe(0);
    expect(summary.impact.return_rate_pct).toBe(0);
    expect(summary.impact.value_created_paise).toBe(0);
    expect(summary.impact.avg_rating).toBeNull();
    expect(summary.pending_request_count).toBe(0);
    expect(summary.upcoming_sessions).toEqual([]);
    expect(summary.recent_completed_sessions).toEqual([]);
  });
});
