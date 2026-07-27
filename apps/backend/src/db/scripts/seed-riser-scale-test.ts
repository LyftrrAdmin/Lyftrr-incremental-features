/**
 * Seeds synthetic Risers into the standing `lyftrr_perftest` database (see
 * `seed-match-scale-test.ts`'s header — same DB, additive, does not touch the
 * already-seeded Lifters). Draws from the exact same track-correlated skill pools
 * as the Lifter seed (`scale-test-shared.ts`) so the two populations produce
 * realistic overlap/no-overlap matches, not two unrelated random distributions.
 * Each Riser gets a `current` role 1-2 levels below a `target` role on the same
 * track (a coherent "trying to grow" persona), plus a real skills array sliced
 * from that track's pool.
 *
 * Additive, not idempotent-guarded — running twice adds more Risers, it does not
 * replace existing ones. Run from apps/backend:
 * `npx tsx src/db/scripts/seed-riser-scale-test.ts <N>` (N defaults to 3000).
 */
import 'dotenv/config';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomUUID } from 'crypto';
import { users, profiles } from '../schema';
import { TRACKS, pickSkills, makeLegMeta } from './scale-test-shared';

const N = Number(process.argv[2] ?? 3000);
const BATCH = 500;

async function main() {
  const pool = new Pool({
    connectionString: 'postgresql://postgres:password@localhost:5432/lyftrr_perftest',
  });
  const db = drizzle(pool);

  console.log(`Seeding ${N} synthetic Risers into lyftrr_perftest...`);

  let inserted = 0;
  while (inserted < N) {
    const batchSize = Math.min(BATCH, N - inserted);
    const userRows = [];
    const profileRows = [];

    for (let i = 0; i < batchSize; i++) {
      const id = randomUUID();
      const track = TRACKS[Math.floor(Math.random() * TRACKS.length)];
      const currentOrdinal = 1 + Math.floor(Math.random() * 3); // 1-3
      const targetOrdinal = currentOrdinal + 1 + Math.floor(Math.random() * 2); // 1-2 levels ahead
      // 3-5 needed skills, matching the real Riser-profile skill-count range seen
      // among the hand-seeded personas (3 skills each).
      const skills = pickSkills(track, 3 + Math.floor(Math.random() * 3));

      userRows.push({
        id,
        clerk_id: `scaletest_riser_${id}`,
        email: `scaletest-riser-${id}@example.com`,
        name: `Scale Test Riser ${inserted + i}`,
        user_type: 'riser' as const,
      });
      profileRows.push({
        user_id: id,
        skills,
        role_resolution_meta: {
          current: makeLegMeta(track, currentOrdinal),
          target: makeLegMeta(track, targetOrdinal),
        },
      });
    }

    await db.insert(users).values(userRows as never);
    await db.insert(profiles).values(profileRows as never);

    inserted += batchSize;
    console.log(`  ${inserted}/${N} Risers seeded...`);
  }

  console.log('Done.');
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
