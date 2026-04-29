import { describe, it, expect, beforeAll, afterAll } from 'vitest';

describe('consent_records schema constraints', () => {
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

  it('inserts a valid consent record with all required fields', async () => {
    if (!db) return;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const userResult = await client.query(
        `INSERT INTO users (clerk_id, email, name, user_type)
         VALUES ('consent-test-user', 'consent@test.com', 'Consent Test', 'riser')
         RETURNING id`
      );
      const userId: string = userResult.rows[0].id;
      const result = await client.query(
        `INSERT INTO consent_records (user_id, purpose, consent_given, privacy_notice_version)
         VALUES ($1, 'onboarding', true, '1.0.0')
         RETURNING id`,
        [userId]
      );
      expect(result.rows[0].id).toBeTruthy();
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('rejects consent record without required user_id', async () => {
    if (!db) return;
    await expect(
      db.query(
        `INSERT INTO consent_records (purpose, consent_given, privacy_notice_version)
         VALUES ('onboarding', true, '1.0.0')`
      )
    ).rejects.toThrow();
  });

  it('rejects consent record without required privacy_notice_version', async () => {
    if (!db) return;
    await expect(
      db.query(
        `INSERT INTO consent_records (user_id, purpose, consent_given)
         VALUES (gen_random_uuid(), 'onboarding', true)`
      )
    ).rejects.toThrow();
  });

  it('rejects consent record without required consent_given', async () => {
    if (!db) return;
    await expect(
      db.query(
        `INSERT INTO consent_records (user_id, purpose, privacy_notice_version)
         VALUES (gen_random_uuid(), 'onboarding', '1.0.0')`
      )
    ).rejects.toThrow();
  });
});
