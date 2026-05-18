/**
 * Seed skills from @lyftrr/constants and warm Redis catalog cache.
 * Idempotent: upserts by key; runs pending migrations first.
 * Run from apps/backend: npm run seed:skills
 */
import path from 'path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { SKILLS } from '@lyftrr/constants';
import Redis from 'ioredis';
import { skills, skillsCatalogMeta } from '../schema/skills';
import { warmRedisCatalog } from '../../services/skills-catalog.service';
import { initResumeSkillLookup } from '../../services/resume-parser.service';

async function main() {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool);

  await migrate(db, {
    migrationsFolder: path.join(__dirname, '..', 'migrations'),
  });
  console.log('[seed-skills] migrations up to date');

  let sortOrder = 0;
  for (const [key, meta] of Object.entries(SKILLS)) {
    sortOrder += 1;
    await db
      .insert(skills)
      .values({
        key,
        label: meta.label,
        category: meta.category,
        aliases: [],
        is_active: true,
        sort_order: sortOrder,
      })
      .onConflictDoUpdate({
        target: skills.key,
        set: {
          label: meta.label,
          category: meta.category,
          is_active: true,
          sort_order: sortOrder,
          updated_at: new Date(),
        },
      });
  }

  const now = new Date();
  await db
    .insert(skillsCatalogMeta)
    .values({ id: 1, version: 1, source: 'seed', last_synced_at: now })
    .onConflictDoUpdate({
      target: skillsCatalogMeta.id,
      set: { source: 'seed', last_synced_at: now },
    });

  const redisUrl = process.env['REDIS_URL'];
  if (redisUrl) {
    const redis = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
    try {
      await redis.connect();
      const { version, count, catalog } = await warmRedisCatalog(db, redis);
      initResumeSkillLookup(catalog);
      console.log(`[seed-skills] Redis catalog warmed v${version} (${count} skills)`);
    } catch (err) {
      console.warn('[seed-skills] Redis warm skipped — start Redis and re-run seed or restart API', err);
    } finally {
      await redis.quit();
    }
  } else {
    console.warn('[seed-skills] REDIS_URL not set — catalog not warmed; restart API after Redis is up');
  }

  console.log(`[seed-skills] done — ${Object.keys(SKILLS).length} skills seeded`);
  await pool.end();
}

main().catch((err) => {
  console.error('[seed-skills] failed', err);
  process.exit(1);
});
