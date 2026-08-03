import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { raiseDispute } from '../../services/session-payment';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

// Covers the exact behavior POST /api/sessions/:id/report-issue's route handler
// maps to a 410 response for (routes/sessions.ts: 'dispute_not_allowed_outside_escrow'
// -> 410) — session-payment.ts itself has no other test coverage today; this stays
// scoped to raiseDispute()'s escrow-window gating rather than the whole payment flow.

let pool: import('pg').Pool;
let riserId = '', lifterId = '';

async function mk(clerk: string, type: string): Promise<string> {
  return (await pool.query(
    `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4)
     ON CONFLICT (clerk_id) DO UPDATE SET user_type = excluded.user_type RETURNING id`,
    [clerk, `${clerk}@x.com`, clerk, type],
  )).rows[0].id as string;
}

async function makeSessionPayment(status: string): Promise<string> {
  const sid = (await pool.query(
    `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
     VALUES ($1,$2,'COMPLETED','Mock Interview', now()) RETURNING id`,
    [riserId, lifterId],
  )).rows[0].id as string;

  const sp = (await pool.query(
    `INSERT INTO session_payments (session_id, riser_id, lifter_id, amount_paise, platform_fee_paise, lifter_payout_paise, status)
     VALUES ($1,$2,$3,100000,15000,85000,$4) RETURNING id`,
    [sid, riserId, lifterId, status],
  )).rows[0].id as string;

  return sp;
}

d('report-issue / raiseDispute (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    riserId = await mk('ri-riser', 'riser');
    lifterId = await mk('ri-lifter', 'lifter');
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM session_disputes WHERE raised_by = $1`, [riserId]);
    await pool.query(`DELETE FROM session_payments WHERE riser_id = $1`, [riserId]);
    await pool.query(`DELETE FROM sessions WHERE riser_id = $1`, [riserId]);
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it('raises a dispute while the session payment is in escrow', async () => {
    const spId = await makeSessionPayment('in_escrow');
    const { disputeId } = await raiseDispute(spId, riserId, 'session_quality', 'Not what I expected');
    expect(disputeId).toBeTruthy();

    const row = await pool.query(`SELECT status FROM session_payments WHERE id = $1`, [spId]);
    expect(row.rows[0].status).toBe('disputed');
  });

  it('rejects reporting an issue once the escrow window has closed', async () => {
    const spId = await makeSessionPayment('released');
    await expect(
      raiseDispute(spId, riserId, 'session_quality', 'Not what I expected'),
    ).rejects.toThrow('dispute_not_allowed_outside_escrow');
  });
});
