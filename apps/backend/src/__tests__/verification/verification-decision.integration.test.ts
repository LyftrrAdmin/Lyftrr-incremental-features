import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// verification.service.ts hands the applicant email off to the governed
// notification system (dispatchNotification) rather than sending directly —
// stub that hand-off here and assert on it. dispatchNotification's own
// preference-resolution/queueing/email-sending correctness is covered by
// notification-dispatch.integration.test.ts; this suite only needs to verify
// verification.service.ts calls it with the right type/payload per decision.
const dispatchNotificationMock = vi.fn(async (_input: unknown) => undefined);
vi.mock('../../services/notification-dispatch.service', () => ({
  dispatchNotification: (input: unknown) => dispatchNotificationMock(input),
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

  it('allows the claiming admin to continue deciding (request_changes) and dispatches a notification', async () => {
    dispatchNotificationMock.mockClear();

    const result = await recordVerificationDecision({
      adminUserId: adminAId,
      lifterId,
      decision: 'request_changes',
      feedback: 'Please add two more references.',
    });

    expect(result.status).toBe('changes_requested');
    expect(result.feedback).toBe('Please add two more references.');
    expect(dispatchNotificationMock).toHaveBeenCalledTimes(1);
    expect(dispatchNotificationMock.mock.calls[0][0]).toMatchObject({
      userId: lifterId,
      type:   'verification_request_changes',
      payload: { message: expect.stringContaining('Please add two more references.') },
    });
  });

  it('dispatches the reject-specific notification type on a reject decision', async () => {
    dispatchNotificationMock.mockClear();

    const result = await recordVerificationDecision({
      adminUserId: adminAId,
      lifterId,
      decision: 'reject',
      feedback: 'Not enough verifiable experience.',
    });

    expect(result.status).toBe('rejected');
    expect(dispatchNotificationMock).toHaveBeenCalledTimes(1);
    expect(dispatchNotificationMock.mock.calls[0][0]).toMatchObject({ type: 'verification_rejected' });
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
