/**
 * One-time backfill: generate a referral_code for every existing user row that
 * doesn't have one yet (new users get one at signup via webhooks/clerk.ts).
 * Idempotent — only touches rows where referral_code IS NULL; safe to re-run.
 * Run from apps/backend: npx ts-node -r dotenv/config -r tsconfig-paths/register src/db/scripts/backfill-referral-codes.ts
 */
import path from 'path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { isNull, eq } from 'drizzle-orm';
import * as schema from '../schema';
import { users } from '../schema/users';
import { generateUniqueReferralCode } from '../../services/referral.service';

async function main() {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool, { schema });

  await migrate(db, {
    migrationsFolder: path.join(__dirname, '..', 'migrations'),
  });
  console.log('[backfill-referral-codes] migrations up to date');

  const rows = await db.select({ id: users.id }).from(users).where(isNull(users.referral_code));
  console.log(`[backfill-referral-codes] ${rows.length} user(s) need a referral code`);

  let updated = 0;
  for (const row of rows) {
    const code = await generateUniqueReferralCode(db);
    await db.update(users).set({ referral_code: code }).where(eq(users.id, row.id));
    updated += 1;
  }

  console.log(`[backfill-referral-codes] done — ${updated} user(s) updated`);
  await pool.end();
}

main().catch((err) => {
  console.error('[backfill-referral-codes] failed', err);
  process.exit(1);
});
