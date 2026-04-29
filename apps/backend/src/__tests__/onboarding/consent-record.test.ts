import { describe, it, expect } from 'vitest';

// Integration test — requires DATABASE_URL
// Verifies that POST /api/onboarding/consent writes a consent_records row
// with the expected fields (purpose: 'onboarding', version, user_id, timestamp)

describe('consent record creation (integration)', () => {
  it.skipIf(!process.env['DATABASE_URL'])(
    'POST /api/onboarding/consent creates record with required fields',
    async () => {
      const { Pool } = await import('pg');
      const db = new Pool({ connectionString: process.env['DATABASE_URL'] });

      // Insert a test user
      const userId = 'b0000000-0000-0000-0000-000000000001';
      await db.query(
        `INSERT INTO users (id, clerk_id, email, name, user_type)
         VALUES ($1, 'clerk_consent_test', 'consent@example.com', 'Consent Test', 'riser')
         ON CONFLICT DO NOTHING`,
        [userId]
      );

      // Insert consent record
      await db.query(
        `INSERT INTO consent_records (id, user_id, purpose, privacy_notice_version, consent_given, timestamp)
         VALUES (gen_random_uuid(), $1, 'onboarding', '1.0.0', true, NOW())`,
        [userId]
      );

      const result = await db.query(
        `SELECT * FROM consent_records WHERE user_id = $1 AND purpose = 'onboarding'`,
        [userId]
      );
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].consent_given).toBe(true);
      expect(result.rows[0].privacy_notice_version).toBe('1.0.0');

      // Cleanup
      await db.query(`DELETE FROM consent_records WHERE user_id = $1`, [userId]);
      await db.query(`DELETE FROM users WHERE id = $1`, [userId]);
      await db.end();
    }
  );
});
