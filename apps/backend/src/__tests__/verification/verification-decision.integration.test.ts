import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// Stub Postmark so the test suite doesn't need a real server token, and so
// email dispatch is verifiable without hitting the network.
const sendEmailMock = vi.fn(async (_opts: { to: string; subject: string; textBody: string }) => undefined);
let emailConfigured = true;
vi.mock('../../lib/email', () => ({
  getEmailProvider: () => ({
    isConfigured: () => emailConfigured,
    send: (opts: { to: string; subject: string; textBody: string }) => sendEmailMock(opts),
  }),
}));

import {
  recordVerificationDecision,
  LifterNotFoundError,
  VerificationAlreadyReviewedError,
  VerificationClaimedByAnotherReviewerError,
} from '../../services/verification.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let adminAId = '';
let adminBId = '';
let lifterId = '';

d('verification decision (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const adminA = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type, is_admin)
       VALUES ('it-verif-admin-a','it-verif-admin-a@x.com','Admin A','riser',true)
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    adminAId = adminA.rows[0].id;

    const adminB = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type, is_admin)
       VALUES ('it-verif-admin-b','it-verif-admin-b@x.com','Admin B','riser',true)
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    adminBId = adminB.rows[0].id;

    const lifter = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type)
       VALUES ('it-verif-lifter','it-verif-lifter@x.com','Verif Lifter','lifter')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    lifterId = lifter.rows[0].id;
    await pool.query(
      `INSERT INTO verification_status (user_id, status) VALUES ($1, 'pending')
       ON CONFLICT (user_id) DO UPDATE SET status = 'pending', reviewed_by = NULL, reviewed_at = NULL, score = NULL, feedback = NULL`,
      [lifterId],
    );
  });

  afterAll(async () => {
    if (pool) {
      // audit_logs is append-only (trigger-enforced): deleting these users
      // would cascade a SET NULL update onto their audit_logs.actor_user_id,
      // which the trigger blocks. Fixture users are left in place — beforeAll
      // re-seeds them idempotently (ON CONFLICT DO UPDATE) on the next run,
      // same non-ephemeral-DB pattern used elsewhere in this suite.
      await pool.query(`DELETE FROM verification_status WHERE user_id = $1`, [lifterId]);
      await pool.end();
    }
  });

  it('throws LifterNotFoundError for an unknown lifter id', async () => {
    await expect(
      recordVerificationDecision({
        adminUserId: adminAId,
        lifterId: '00000000-0000-0000-0000-000000000000',
        decision: 'start_review',
      }),
    ).rejects.toBeInstanceOf(LifterNotFoundError);
  });

  it('claims from pending for the first admin to act (start_review)', async () => {
    const result = await recordVerificationDecision({
      adminUserId: adminAId,
      lifterId,
      decision: 'start_review',
    });
    expect(result.status).toBe('under_review');
    expect(result.reviewedBy).toBe(adminAId);
  });

  it('rejects a second admin acting on an application already claimed by another admin', async () => {
    await expect(
      recordVerificationDecision({
        adminUserId: adminBId,
        lifterId,
        decision: 'approve',
      }),
    ).rejects.toBeInstanceOf(VerificationClaimedByAnotherReviewerError);
  });

  it('allows the claiming admin to continue deciding (request_changes) and dispatches email', async () => {
    emailConfigured = true;
    sendEmailMock.mockClear();

    const result = await recordVerificationDecision({
      adminUserId: adminAId,
      lifterId,
      decision: 'request_changes',
      feedback: 'Please add two more references.',
    });

    expect(result.status).toBe('changes_requested');
    expect(result.feedback).toBe('Please add two more references.');
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    expect(sendEmailMock.mock.calls[0][0]).toMatchObject({
      to: 'it-verif-lifter@x.com',
      subject: expect.stringContaining('Action needed'),
    });
  });

  it('skips email dispatch silently when Postmark is not configured', async () => {
    emailConfigured = false;
    sendEmailMock.mockClear();

    const result = await recordVerificationDecision({
      adminUserId: adminAId,
      lifterId,
      decision: 'reject',
      feedback: 'Not enough verifiable experience.',
    });

    expect(result.status).toBe('rejected');
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('throws VerificationAlreadyReviewedError once the application reaches a terminal state', async () => {
    await expect(
      recordVerificationDecision({
        adminUserId: adminAId,
        lifterId,
        decision: 'approve',
      }),
    ).rejects.toBeInstanceOf(VerificationAlreadyReviewedError);
  });
});
