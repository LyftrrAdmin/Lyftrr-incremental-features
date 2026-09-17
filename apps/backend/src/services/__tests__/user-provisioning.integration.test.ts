import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;

d('insertUserIfPossible (integration)', () => {
  let insertUserIfPossible: typeof import('../user-provisioning.service').insertUserIfPossible;
  let EmailAlreadyRegisteredError: typeof import('../user-provisioning.service').EmailAlreadyRegisteredError;
  let getDb: typeof import('../../db').getDb;

  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });

    const svc = await import('../user-provisioning.service');
    insertUserIfPossible = svc.insertUserIfPossible;
    EmailAlreadyRegisteredError = svc.EmailAlreadyRegisteredError;
    getDb = (await import('../../db')).getDb;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM users WHERE clerk_id LIKE 'user-provisioning-test-%'`);
      await pool.end();
    }
  });

  it('absorbs a concurrent-insert race on the same clerk_id as a silent no-op', async () => {
    const db = getDb();
    const values = {
      clerk_id: 'user-provisioning-test-race',
      email: 'user-provisioning-test-race@x.com',
      name: 'Race Test',
      user_type: 'riser' as const,
    };
    const first = await insertUserIfPossible(db, values);
    expect(first).not.toBeNull();

    const second = await insertUserIfPossible(db, values);
    expect(second).toBeNull();
  });

  it('throws EmailAlreadyRegisteredError when a different clerk_id reuses an existing email', async () => {
    const db = getDb();
    const email = 'user-provisioning-test-dup@x.com';
    await insertUserIfPossible(db, {
      clerk_id: 'user-provisioning-test-original',
      email,
      name: 'Original Owner',
      user_type: 'riser',
    });

    await expect(
      insertUserIfPossible(db, {
        clerk_id: 'user-provisioning-test-new-account',
        email,
        name: 'New Account, Same Email',
        user_type: 'riser',
      }),
    ).rejects.toThrow(EmailAlreadyRegisteredError);

    // Never actually inserted — confirms the failure didn't leave a partial row.
    const [row] = await pool.query(
      `SELECT id FROM users WHERE clerk_id = 'user-provisioning-test-new-account'`,
    ).then((r) => r.rows);
    expect(row).toBeUndefined();
  });
});
