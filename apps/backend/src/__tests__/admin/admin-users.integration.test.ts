import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Request } from 'express';
import {
  searchAdminUsers,
  suspendUser,
  restoreUser,
  UserNotFoundError,
  CannotModerateSelfError,
  CannotSuspendAdminError,
  UserAlreadySuspendedError,
  UserNotSuspendedError,
} from '../../services/admin-users.service';
import { authenticateTrajectoryRequest } from '../../middleware/trajectory-auth';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let adminId = '';
let riserId = '';
let lifterId = '';

function testReq(userId: string): Request {
  return { headers: { 'x-lyftrr-test-user-id': userId } } as unknown as Request;
}

d('admin user lookup & moderation (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const admin = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type, is_admin)
       VALUES ('it-adminusr-admin','it-adminusr-admin@x.com','Ops Admin','riser',true)
       ON CONFLICT (clerk_id) DO UPDATE SET is_admin = true, account_status = 'active' RETURNING id`,
    );
    adminId = admin.rows[0].id;

    const riser = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type)
       VALUES ('it-adminusr-riser','it-adminusr-riser@x.com','Priya Riser','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET account_status = 'active', suspended_at = NULL, suspended_reason = NULL, suspended_by = NULL RETURNING id`,
    );
    riserId = riser.rows[0].id;
    await pool.query(
      `INSERT INTO profiles (user_id, phone) VALUES ($1, '+919876500000')
       ON CONFLICT (user_id) DO UPDATE SET phone = '+919876500000'`,
      [riserId],
    );

    const lifter = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type)
       VALUES ('it-adminusr-lifter','it-adminusr-lifter@x.com','Amit Lifter','lifter')
       ON CONFLICT (clerk_id) DO UPDATE SET account_status = 'active' RETURNING id`,
    );
    lifterId = lifter.rows[0].id;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM profiles WHERE user_id = $1`, [riserId]);
      // audit_logs is append-only — suspending users referenced by it cannot be
      // deleted (the SET NULL cascade would itself hit the append-only
      // trigger); leave fixture users in place, reset idempotently above.
      await pool.query(`UPDATE users SET account_status = 'active', suspended_at = NULL, suspended_reason = NULL, suspended_by = NULL WHERE id = ANY($1)`, [[riserId, lifterId]]);
      await pool.end();
    }
  });

  describe('searchAdminUsers', () => {
    it('finds a user by name', async () => {
      const result = await searchAdminUsers({ search: 'Priya Riser', page: 1, limit: 20 });
      expect(result.users.some((u) => u.id === riserId)).toBe(true);
    });

    it('finds a user by email', async () => {
      const result = await searchAdminUsers({ search: 'it-adminusr-lifter@x.com', page: 1, limit: 20 });
      expect(result.users.some((u) => u.id === lifterId)).toBe(true);
    });

    it('finds a user by phone', async () => {
      const result = await searchAdminUsers({ search: '+919876500000', page: 1, limit: 20 });
      expect(result.users.some((u) => u.id === riserId)).toBe(true);
    });

    it('filters by user_type', async () => {
      const result = await searchAdminUsers({ search: 'it-adminusr-', userType: 'lifter', page: 1, limit: 20 });
      expect(result.users.every((u) => u.user_type === 'lifter')).toBe(true);
      expect(result.users.some((u) => u.id === lifterId)).toBe(true);
    });
  });

  describe('suspendUser / restoreUser', () => {
    it('suspends a user, writes an audit log, and blocks the central auth gate', async () => {
      const before = await authenticateTrajectoryRequest(testReq(riserId));
      expect(before?.userId).toBe(riserId);

      const result = await suspendUser(adminId, riserId, 'Repeated policy violations');
      expect(result.account_status).toBe('suspended');
      expect(result.suspended_reason).toBe('Repeated policy violations');
      expect(result.suspended_by).toBe(adminId);

      const auditRow = await pool.query(
        `SELECT action, metadata FROM audit_logs WHERE entity_id = $1 AND action = 'USER_SUSPENDED' ORDER BY created_at DESC LIMIT 1`,
        [riserId],
      );
      expect(auditRow.rows[0]?.metadata).toMatchObject({ reason: 'Repeated policy violations' });

      const after = await authenticateTrajectoryRequest(testReq(riserId));
      expect(after).toBeNull();
    });

    it('rejects suspending the same account twice', async () => {
      await expect(suspendUser(adminId, riserId, 'again')).rejects.toBeInstanceOf(UserAlreadySuspendedError);
    });

    it('restores a suspended account and the auth gate opens again', async () => {
      const result = await restoreUser(adminId, riserId);
      expect(result.account_status).toBe('active');
      expect(result.suspended_reason).toBeNull();

      const ctx = await authenticateTrajectoryRequest(testReq(riserId));
      expect(ctx?.userId).toBe(riserId);
    });

    it('rejects restoring an account that is not suspended', async () => {
      await expect(restoreUser(adminId, riserId)).rejects.toBeInstanceOf(UserNotSuspendedError);
    });

    it('rejects an admin suspending themselves', async () => {
      await expect(suspendUser(adminId, adminId, 'oops')).rejects.toBeInstanceOf(CannotModerateSelfError);
    });

    it('rejects suspending an admin account regardless of who the caller is', async () => {
      // caller (riserId) != target (adminId) — proves the is_admin guard fires
      // independently of the separate self-suspend guard tested above.
      await expect(suspendUser(riserId, adminId, 'oops')).rejects.toBeInstanceOf(CannotSuspendAdminError);
    });

    it('throws UserNotFoundError for an unknown target', async () => {
      await expect(
        suspendUser(adminId, '00000000-0000-0000-0000-000000000000', 'x'),
      ).rejects.toBeInstanceOf(UserNotFoundError);
    });
  });
});
