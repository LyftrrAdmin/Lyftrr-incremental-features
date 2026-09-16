import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getTableColumns } from 'drizzle-orm';
import { trajectoryActivities } from '../schema/trajectory-activities';

const MIGRATIONS = join(__dirname, '..', 'migrations');
const TAG = '0075_milestone_action_detail';
const RUN_DB_TESTS = Boolean(process.env['RUN_DB_TESTS']);

// The DB-free half. It runs everywhere, including CI without Postgres, and it
// covers the failure mode that actually bites: a migration file that exists but
// is never registered in meta/_journal.json. The drizzle migrate() runner reads
// the journal, not the directory, so an unregistered file is silently skipped â€”
// every later task then "works" while writing nothing.
describe('migration 0075 (details + gain on trajectory_activities)', () => {
  it('is registered in the drizzle journal', () => {
    const journal = JSON.parse(
      readFileSync(join(MIGRATIONS, 'meta', '_journal.json'), 'utf-8')
    ) as { entries: { idx: number; tag: string }[] };
    const entry = journal.entries.find((e) => e.tag === TAG);
    expect(entry, `${TAG} missing from meta/_journal.json`).toBeDefined();
    expect(entry!.idx).toBe(75);
  });

  it('adds both columns and nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, `${TAG}.sql`), 'utf-8');
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "details" jsonb DEFAULT '\[\]'::jsonb NOT NULL/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "gain" text/);
    // Additive only: a rewrite or a destructive statement here would lock a
    // table that already holds every Riser's checklist progress.
    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/ALTER COLUMN/i);
    expect(sql).not.toMatch(/\bUPDATE\b/i);
  });

  it('exposes details and gain on the drizzle table', () => {
    const columns = getTableColumns(trajectoryActivities);
    expect(columns.details).toBeDefined();
    expect(columns.details.notNull).toBe(true);
    expect(columns.details.hasDefault).toBe(true);
    expect(columns.gain).toBeDefined();
    // gain is nullable, so a legacy row reads back as null rather than ''.
    expect(columns.gain.notNull).toBe(false);
  });

  it('leaves the columns the rollup depends on untouched', () => {
    const columns = getTableColumns(trajectoryActivities);
    for (const name of ['status', 'activity_order', 'skill_key', 'action']) {
      expect(columns[name as keyof typeof columns], name).toBeDefined();
    }
  });
});

// The integration half. Gated on an explicit RUN_DB_TESTS opt-in rather than
// on DATABASE_URL: `src/__tests__/setup-env.ts` does
// `process.env.DATABASE_URL ??= 'postgres://test:test@127.0.0.1:5432/...'`, so
// the `if (!databaseUrl) return` guard the older migration tests use never
// fires â€” they do not skip, they hang for 10s and fail wherever no local
// Postgres is listening (migration-0003.test.ts fails on this workstation for
// exactly that reason). A green `nx test backend` is therefore NOT evidence
// that this migration applied. To assert that:
//   RUN_DB_TESTS=1 DATABASE_URL=postgres://... npx nx test backend
describe.skipIf(!RUN_DB_TESTS)('migration 0075 against a real database', () => {
  let db: import('pg').Pool | null = null;

  beforeAll(async () => {
    const { Pool } = await import('pg');
    // Fail fast instead of sitting on the hook timeout when the host is
    // unreachable - an IP-blocked dev database should say so, not hang.
    db = new Pool({
      connectionString: process.env['DATABASE_URL'],
      connectionTimeoutMillis: 4000,
    });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(db), { migrationsFolder: './src/db/migrations' });
  });

  afterAll(async () => {
    await db?.end();
  });

  it('details defaults to an empty json array and is not null', async () => {
    const result = await db!.query(
      `SELECT data_type, is_nullable, column_default
         FROM information_schema.columns
        WHERE table_name = 'trajectory_activities' AND column_name = 'details'`
    );
    expect(result.rows[0]?.data_type).toBe('jsonb');
    expect(result.rows[0]?.is_nullable).toBe('NO');
    expect(String(result.rows[0]?.column_default)).toContain('[]');
  });

  it('gain is nullable text', async () => {
    const result = await db!.query(
      `SELECT data_type, is_nullable
         FROM information_schema.columns
        WHERE table_name = 'trajectory_activities' AND column_name = 'gain'`
    );
    expect(result.rows[0]?.data_type).toBe('text');
    expect(result.rows[0]?.is_nullable).toBe('YES');
  });
});
