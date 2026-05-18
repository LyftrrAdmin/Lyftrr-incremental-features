import { describe, it, expect, beforeAll, afterAll } from 'vitest';

describe('audit_logs append-only trigger', () => {
  let db: import('pg').Pool | null = null;

  beforeAll(async () => {
    const databaseUrl = process.env['DATABASE_URL'];
    if (!databaseUrl) return;
    const { Pool } = await import('pg');
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { ensureAuditTrigger } = await import('..');
    db = new Pool({ connectionString: databaseUrl });
    await migrate(drizzle(db), { migrationsFolder: './src/db/migrations' });
    await ensureAuditTrigger(databaseUrl);
  });

  afterAll(async () => {
    await db?.end();
  });

  it('INSERT into audit_logs succeeds', async () => {
    if (!db) return;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `INSERT INTO audit_logs (action, entity_type, entity_id)
         VALUES ('USER_CREATED', 'user', gen_random_uuid())
         RETURNING id`,
      );
      expect(result.rows[0].id).toBeTruthy();
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('UPDATE on audit_logs is rejected by trigger', async () => {
    if (!db) return;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const insertResult = await client.query(
        `INSERT INTO audit_logs (action, entity_type, entity_id)
         VALUES ('USER_CREATED', 'user', gen_random_uuid())
         RETURNING id`,
      );
      const logId: string = insertResult.rows[0].id;
      await expect(
        client.query(
          `UPDATE audit_logs SET entity_type = 'tampered' WHERE id = $1`,
          [logId],
        ),
      ).rejects.toThrow('append-only');
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('DELETE on audit_logs is rejected by trigger', async () => {
    if (!db) return;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const insertResult = await client.query(
        `INSERT INTO audit_logs (action, entity_type, entity_id)
         VALUES ('USER_CREATED', 'user', gen_random_uuid())
         RETURNING id`,
      );
      const logId: string = insertResult.rows[0].id;
      await expect(
        client.query(`DELETE FROM audit_logs WHERE id = $1`, [logId]),
      ).rejects.toThrow('append-only');
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });
});
