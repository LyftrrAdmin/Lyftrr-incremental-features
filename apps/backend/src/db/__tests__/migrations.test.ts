import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// Integration test — requires a real PostgreSQL instance (testcontainers or env DATABASE_URL)
// Run with: DATABASE_URL=postgres://... vitest

const TEST_TABLES = [
  'users',
  'profiles',
  'verification_status',
  'sessions',
  'consent_records',
  'audit_logs',
];

const TEST_ENUMS = [
  'user_type',
  'session_status',
  'consent_purpose',
  'verification_status_state',
  'audit_action',
];

describe('Sprint 1 DB migrations', () => {
  let db: import('pg').Pool | null = null;

  beforeAll(async () => {
    const databaseUrl = process.env['DATABASE_URL'];
    if (!databaseUrl) {
      console.warn('DATABASE_URL not set — skipping migration integration tests');
      return;
    }
    const { Pool } = await import('pg');
    db = new Pool({ connectionString: databaseUrl });
    // Run migrations
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const drizzleDb = drizzle(db);
    await migrate(drizzleDb, { migrationsFolder: './src/db/migrations' });
  });

  afterAll(async () => {
    await db?.end();
  });

  it.each(TEST_TABLES)('table %s exists after migration', async (tableName) => {
    if (!db) return;
    const result = await db.query(
      `SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = $1
      ) AS exists`,
      [tableName]
    );
    expect(result.rows[0].exists).toBe(true);
  });

  it.each(TEST_ENUMS)('enum type %s exists after migration', async (enumName) => {
    if (!db) return;
    const result = await db.query(
      `SELECT EXISTS (
        SELECT FROM pg_type WHERE typname = $1
      ) AS exists`,
      [enumName]
    );
    expect(result.rows[0].exists).toBe(true);
  });

  it('users table has required columns', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'users' ORDER BY column_name`
    );
    const columns = result.rows.map((r: { column_name: string }) => r.column_name);
    expect(columns).toContain('id');
    expect(columns).toContain('clerk_id');
    expect(columns).toContain('email');
    expect(columns).toContain('user_type');
    expect(columns).toContain('created_at');
  });

  it('profiles table has user_id as PK and FK to users', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT kcu.column_name, tc.constraint_type
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
       WHERE tc.table_name = 'profiles'
         AND tc.constraint_type IN ('PRIMARY KEY', 'FOREIGN KEY')`
    );
    const constraints = result.rows.map((r: { column_name: string; constraint_type: string }) =>
      `${r.constraint_type}:${r.column_name}`
    );
    expect(constraints).toContain('PRIMARY KEY:user_id');
    expect(constraints).toContain('FOREIGN KEY:user_id');
  });

  it('profiles table has onboarding draft columns', async () => {
    if (!db) return;
    const result = await db.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'profiles'
         AND column_name IN ('riser_draft', 'riser_draft_step', 'lifter_draft', 'lifter_draft_step', 'draft_last_updated')`
    );
    const columns = result.rows.map((r: { column_name: string }) => r.column_name);
    expect(columns).toContain('riser_draft');
    expect(columns).toContain('riser_draft_step');
    expect(columns).toContain('lifter_draft');
    expect(columns).toContain('lifter_draft_step');
    expect(columns).toContain('draft_last_updated');
  });
});
