/**
 * One-time backfill: populates lifter_match_index for every existing Lifter/both
 * user. The 4 maintenance triggers (db/index.ts's ensureLifterMatchIndexTriggers)
 * only fire on new writes to lifter_skills/profiles/verification_status/
 * service_offerings going forward — a Lifter who signed up before those triggers
 * existed has no lifter_match_index row at all until something about them changes
 * again. This script closes that gap for existing data, using the exact same
 * "always recompute fresh" logic the triggers themselves use.
 * Idempotent (ON CONFLICT DO UPDATE) — safe to re-run any time, e.g. after a data
 * import or if the table is ever dropped and recreated.
 * Run from apps/backend: npx ts-node -r dotenv/config -r tsconfig-paths/register src/db/scripts/backfill-lifter-match-index.ts
 */
import path from 'path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import * as schema from '../schema';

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
  console.log('[backfill-lifter-match-index] migrations up to date');

  const result = await pool.query(`
    INSERT INTO lifter_match_index (lifter_id, skill_keys, track_id, ordinal, is_bookable, rating_score, reliability_score, updated_at)
    SELECT
      u.id,
      COALESCE(
        (SELECT array_agg(ls.skill_key) FROM lifter_skills ls WHERE ls.lifter_id = u.id),
        '{}'
      ),
      p.role_resolution_meta -> 'current' ->> 'trackId',
      (p.role_resolution_meta -> 'current' ->> 'ordinal')::integer,
      EXISTS(
        SELECT 1 FROM verification_status vs WHERE vs.user_id = u.id AND vs.status = 'approved'
      ) AND EXISTS(
        SELECT 1 FROM service_offerings so
        WHERE so.lifter_id = u.id AND so.is_active = true AND so.approval_status = 'approved'
      ),
      CASE WHEN p.rating_avg IS NULL THEN NULL ELSE (p.rating_avg * 20)::integer END,
      p.lifter_reliability_score,
      now()
    FROM users u
    JOIN profiles p ON p.user_id = u.id
    WHERE u.user_type IN ('lifter', 'both')
    ON CONFLICT (lifter_id) DO UPDATE SET
      skill_keys = EXCLUDED.skill_keys,
      track_id = EXCLUDED.track_id,
      ordinal = EXCLUDED.ordinal,
      is_bookable = EXCLUDED.is_bookable,
      rating_score = EXCLUDED.rating_score,
      reliability_score = EXCLUDED.reliability_score,
      updated_at = now();
  `);

  console.log(`[backfill-lifter-match-index] done — ${result.rowCount} lifter(s) upserted`);
  await pool.end();
}

main().catch((err) => {
  console.error('[backfill-lifter-match-index] failed', err);
  process.exit(1);
});
