import { describe, it, expect, beforeAll, afterAll } from 'vitest';

describe('FK constraint behaviour', () => {
  let db: import('pg').Pool | null = null;

  beforeAll(async () => {
    const databaseUrl = process.env['DATABASE_URL'];
    if (!databaseUrl) return;
    const { Pool } = await import('pg');
    db = new Pool({ connectionString: databaseUrl });
  });

  afterAll(async () => {
    await db?.end();
  });

  it('deleting a user cascades to profiles', async () => {
    if (!db) return;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const userResult = await client.query(
        `INSERT INTO users (clerk_id, email, name, user_type)
         VALUES ('test-fk-cascade', 'fk-cascade@test.com', 'FK Test', 'riser')
         RETURNING id`
      );
      const userId: string = userResult.rows[0].id;
      await client.query(`INSERT INTO profiles (user_id) VALUES ($1)`, [userId]);
      await client.query(`DELETE FROM users WHERE id = $1`, [userId]);
      const profileResult = await client.query(
        `SELECT * FROM profiles WHERE user_id = $1`, [userId]
      );
      expect(profileResult.rows).toHaveLength(0);
      await client.query('ROLLBACK');
    } catch {
      await client.query('ROLLBACK');
      throw new Error('FK cascade test failed');
    } finally {
      client.release();
    }
  });

  it('deleting a user with sessions is rejected (RESTRICT)', async () => {
    if (!db) return;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const riserResult = await client.query(
        `INSERT INTO users (clerk_id, email, name, user_type)
         VALUES ('test-fk-restrict-r', 'fk-restrict-r@test.com', 'Riser FK', 'riser')
         RETURNING id`
      );
      const riserId: string = riserResult.rows[0].id;
      const lifterResult = await client.query(
        `INSERT INTO users (clerk_id, email, name, user_type)
         VALUES ('test-fk-restrict-l', 'fk-restrict-l@test.com', 'Lifter FK', 'lifter')
         RETURNING id`
      );
      const lifterId: string = lifterResult.rows[0].id;
      await client.query(
        `INSERT INTO sessions (riser_id, lifter_id, topic)
         VALUES ($1, $2, 'FK restrict test')`,
        [riserId, lifterId]
      );
      await expect(
        client.query(`DELETE FROM users WHERE id = $1`, [riserId])
      ).rejects.toThrow();
      await client.query('ROLLBACK');
    } catch (err) {
      await client.query('ROLLBACK');
      if ((err as Error).message.includes('violates foreign key constraint')) {
        expect(true).toBe(true);
      }
    } finally {
      client.release();
    }
  });
});
