import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

// vi.hoisted — vi.mock factories run before top-level const initializers, so a
// plain const referenced inside one would hit a TDZ error.
const { TEST_ADMIN_ID } = vi.hoisted(() => ({ TEST_ADMIN_ID: '00000000-0000-0000-0000-000000000001' }));

vi.mock('../../lib/require-admin', () => ({
  requireAdminUser: vi.fn(async () => ({ isAdmin: true, userId: TEST_ADMIN_ID })),
}));

let pool: import('pg').Pool;
let app: express.Express;

d('admin escrow-release queue pause/resume (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    await pool.query(
      `INSERT INTO users (id, clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4,'lifter')
       ON CONFLICT (id) DO NOTHING`,
      [TEST_ADMIN_ID, 'escrow-queue-test-admin', 'escrow-queue-test-admin@x.com', 'Escrow Queue Test Admin'],
    );

    const { adminStuckPayoutsRouter } = await import('../../routes/admin/stuck-payouts');
    app = express();
    app.use(express.json());
    app.use('/api/admin/stuck-payouts', adminStuckPayoutsRouter);
  });

  afterAll(async () => {
    // Leave the real queue resumed — this test's job is to prove the toggle
    // works, not to leave the local dev queue paused afterward.
    const { getEscrowReleaseQueue } = await import('../../workers/escrow-release.queue');
    await getEscrowReleaseQueue().resume();
    await getEscrowReleaseQueue().close();

    // audit_logs is append-only (no UPDATE/DELETE, enforced by a DB trigger) —
    // this test's two rows are left in place, same as any other audit entry.
    if (pool) await pool.end();
  });

  it('reports the queue as not paused initially', async () => {
    const res = await request(app).get('/api/admin/stuck-payouts/escrow-release-queue/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ paused: false });
  });

  it('pauses the real queue against local Redis and audit-logs it', async () => {
    const res = await request(app).post('/api/admin/stuck-payouts/escrow-release-queue/pause');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ paused: true });

    const { getEscrowReleaseQueue } = await import('../../workers/escrow-release.queue');
    expect(await getEscrowReleaseQueue().isPaused()).toBe(true);

    const statusRes = await request(app).get('/api/admin/stuck-payouts/escrow-release-queue/status');
    expect(statusRes.body).toEqual({ paused: true });

    const log = await pool.query(
      `SELECT metadata FROM audit_logs WHERE actor_user_id = $1 AND action = 'ADMIN_ACTION' ORDER BY created_at DESC LIMIT 1`,
      [TEST_ADMIN_ID],
    );
    expect(log.rows[0]?.metadata).toEqual({ action: 'escrow_release_queue_paused' });
  });

  it('still accepts scheduling a delayed job while paused (jobs queue up, nothing rejects)', async () => {
    const { getEscrowReleaseQueue } = await import('../../workers/escrow-release.queue');
    const queue = getEscrowReleaseQueue();
    const job = await queue.add(
      'release',
      { sessionPaymentId: 'escrow-queue-test-payment' },
      { jobId: 'escrow-escrow-queue-test-payment', delay: 48 * 60 * 60 * 1000 },
    );
    expect(job.id).toBeTruthy();

    const counts = await queue.getJobCounts('delayed');
    expect(counts['delayed']).toBeGreaterThan(0);

    await job.remove();
  });

  it('resumes the real queue and audit-logs it', async () => {
    const res = await request(app).post('/api/admin/stuck-payouts/escrow-release-queue/resume');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ paused: false });

    const { getEscrowReleaseQueue } = await import('../../workers/escrow-release.queue');
    expect(await getEscrowReleaseQueue().isPaused()).toBe(false);

    const log = await pool.query(
      `SELECT metadata FROM audit_logs WHERE actor_user_id = $1 AND action = 'ADMIN_ACTION' ORDER BY created_at DESC LIMIT 1`,
      [TEST_ADMIN_ID],
    );
    expect(log.rows[0]?.metadata).toEqual({ action: 'escrow_release_queue_resumed' });
  });
});
