import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// Integration test for Sprint 2 (migration 0001_natural_justice.sql)
// Requires a real PostgreSQL instance with Sprint 1 migrations already applied.
// Run with: DATABASE_URL=postgres://... vitest

describe('Sprint 2 DB migration (0003 onboarding schema)', () => {
  let db: import('pg').Pool | null = null;

  beforeAll(async () => {
    const databaseUrl = process.env['DATABASE_URL'];
    if (!databaseUrl) {
      console.warn('DATABASE_URL not set — skipping Sprint 2 migration integration tests');
      return;
    }
    const { Pool } = await import('pg');
    db = new Pool({ connectionString: databaseUrl });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const drizzleDb = drizzle(db);
    await migrate(drizzleDb, { migrationsFolder: './src/db/migrations' });
  });

  afterAll(async () => {
    await db?.end();
  });

  it('learning_preferences table exists', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'learning_preferences') AS exists`
    );
    expect(result.rows[0].exists).toBe(true);
  });

  it('availability_preferences table was dropped (migration 0016)', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'availability_preferences') AS exists`
    );
    expect(result.rows[0].exists).toBe(false);
  });

  it('availability_windows and availability_exceptions tables exist (migration 0015)', async () => {
    if (!db) return;
    for (const table of ['availability_windows', 'availability_exceptions']) {
      const result = await db.query(
        `SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1) AS exists`,
        [table]
      );
      expect(result.rows[0].exists).toBe(true);
    }
  });

  it('service_offerings table exists', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'service_offerings') AS exists`
    );
    expect(result.rows[0].exists).toBe(true);
  });

  it('service_offerings accepts 2 rows with same lifter_id', async () => {
    if (!db) return;
    // Insert a test user first
    const userId = 'a0000000-0000-0000-0000-000000000001';
    await db.query(
      `INSERT INTO users (id, clerk_id, email, name, user_type) VALUES ($1, 'clerk_test_1', 'test@example.com', 'Test User', 'lifter') ON CONFLICT DO NOTHING`,
      [userId]
    );
    await db.query(
      `INSERT INTO service_offerings (lifter_id, title, category, duration_minutes, price_inr, description, delivery_format)
       VALUES ($1, 'Resume Review', 'resume_review', 30, 500, 'I will review your resume', 'video_call'),
              ($1, 'Mock Interview', 'mock_interview', 60, 1000, 'I will conduct a mock interview', 'video_call')`,
      [userId]
    );
    const count = await db.query(
      `SELECT COUNT(*) as cnt FROM service_offerings WHERE lifter_id = $1`,
      [userId]
    );
    expect(parseInt(count.rows[0].cnt)).toBe(2);
    // Cleanup
    await db.query(`DELETE FROM service_offerings WHERE lifter_id = $1`, [userId]);
    await db.query(`DELETE FROM users WHERE id = $1`, [userId]);
  });

  it('profiles table has Sprint 2 columns and they are nullable', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'profiles' ORDER BY column_name`
    );
    const cols = Object.fromEntries(
      result.rows.map((r: { column_name: string; is_nullable: string }) => [r.column_name, r.is_nullable])
    );
    expect(cols).toHaveProperty('career_ambition');
    expect(cols).toHaveProperty('industry');
    expect(cols).toHaveProperty('professional_function');
    expect(cols).toHaveProperty('resume_parsed');
    expect(cols).toHaveProperty('key_achievements');
    expect(cols).toHaveProperty('certifications');
    expect(cols['career_ambition']).toBe('YES');
    expect(cols['industry']).toBe('YES');
  });

  it('profiles table does NOT have skills_to_develop column', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'skills_to_develop'`
    );
    expect(result.rows).toHaveLength(0);
  });

  it('audit_action enum includes all 5 Sprint 2 auth event types', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT enumlabel FROM pg_enum
       JOIN pg_type ON pg_enum.enumtypid = pg_type.oid
       WHERE pg_type.typname = 'audit_action'`
    );
    const labels = result.rows.map((r: { enumlabel: string }) => r.enumlabel);
    expect(labels).toContain('SIGN_IN');
    expect(labels).toContain('SIGN_OUT');
    expect(labels).toContain('SIGN_UP');
    expect(labels).toContain('TOKEN_REFRESH');
    expect(labels).toContain('AUTH_FAILURE');
  });

  it('session_style enum exists', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT EXISTS (SELECT FROM pg_type WHERE typname = 'session_style') AS exists`
    );
    expect(result.rows[0].exists).toBe(true);
  });

  it('frequency_preference enum exists', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT EXISTS (SELECT FROM pg_type WHERE typname = 'frequency_preference') AS exists`
    );
    expect(result.rows[0].exists).toBe(true);
  });
});
