/**
 * Seeds synthetic Lifters + one Riser into the standing `lyftrr_perftest` database (a
 * second, isolated database on the same local Postgres server — never the real `lyftrr`
 * dev DB) for scale/performance testing at realistic volume. Not idempotent — truncate
 * first if reseeding: `TRUNCATE users CASCADE;` (cascades to all dependent tables).
 * Realistic mix by design: skills correlate with each Lifter's career track (an
 * engineering-track Lifter gets engineering skills, a sales-track Lifter gets sales
 * skills — never an unrelated mix), skewed within-track popularity (a track's first
 * few "core" skills picked more often than its longer tail), varied ordinals/
 * experience/industry, and a realistic eligibility mix (~70% approved verification,
 * ~90% have an offering, ~80% of those approved) — not everyone passes every filter,
 * matching the real platform.
 *
 * Run from apps/backend: `npx ts-node -r dotenv/config -r tsconfig-paths/register -T
 * src/db/scripts/seed-match-scale-test.ts <N>` (N defaults to 5000). Originated from the
 * DRIFT-024 lifter-matching scale validation (see `_command-center/drift-log.md`), but
 * `lyftrr_perftest` is a standing resource — reuse this for any future feature that
 * needs a realistic large-volume dataset to test against, not just matching.
 */
import 'dotenv/config';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomUUID } from 'crypto';
import {
  users,
  profiles,
  lifterSkills,
  verificationStatus,
  serviceOfferings,
} from '../schema';
import {
  TRACKS,
  TRACK_SKILLS,
  EXPERIENCE_BANDS,
  INDUSTRIES,
  OFFERING_CATEGORIES,
  randomPriceInr,
  randomVerificationStatus,
  randomOffering,
  pickSkills,
  makeMeta,
} from './scale-test-shared';

const N = Number(process.argv[2] ?? 5000);
const BATCH = 1000;

async function main() {
  const pool = new Pool({
    connectionString: 'postgresql://postgres:password@localhost:5432/lyftrr_perftest',
  });
  const db = drizzle(pool);

  console.log(`Seeding ${N} synthetic Lifters into lyftrr_perftest...`);

  const riserId = randomUUID();
  await db.insert(users).values({
    id: riserId,
    clerk_id: `scaletest_riser_${riserId}`,
    email: `scaletest-riser-${riserId}@example.com`,
    name: 'Scale Test Riser',
    user_type: 'riser',
  } as never);
  await db.insert(profiles).values({
    user_id: riserId,
    // Riser's needed skills match their own track (product_ic_eng, same as TRACKS[0])
    // — a coherent persona, same reasoning as pickSkills() below.
    skills: [...TRACK_SKILLS[TRACKS[0]].slice(0, 3)],
    role_resolution_meta: {
      current: makeMeta(TRACKS[0], 2).current,
      target: makeMeta(TRACKS[0], 4).current,
    },
  } as never);
  console.log(`Riser seeded: ${riserId}`);

  let inserted = 0;
  while (inserted < N) {
    const batchSize = Math.min(BATCH, N - inserted);
    const userRows = [];
    const profileRows = [];
    const skillRows: { lifter_id: string; skill_key: string; proficiency: string }[] = [];
    const verificationRows = [];
    const offeringRows = [];

    for (let i = 0; i < batchSize; i++) {
      const id = randomUUID();
      const track = TRACKS[Math.floor(Math.random() * TRACKS.length)];
      const ordinal = 1 + Math.floor(Math.random() * 5);
      const skills = pickSkills(track);

      userRows.push({
        id,
        clerk_id: `scaletest_lifter_${id}`,
        email: `scaletest-lifter-${id}@example.com`,
        name: `Scale Test Lifter ${inserted + i}`,
        user_type: 'lifter' as const,
      });
      profileRows.push({
        user_id: id,
        role_resolution_meta: makeMeta(track, ordinal),
        years_experience: EXPERIENCE_BANDS[Math.floor(Math.random() * EXPERIENCE_BANDS.length)],
        industry: INDUSTRIES[Math.floor(Math.random() * INDUSTRIES.length)],
        expertise_areas: skills,
      });
      for (const skillKey of skills) {
        skillRows.push({ lifter_id: id, skill_key: skillKey, proficiency: 'intermediate' });
      }
      verificationRows.push({ user_id: id, status: randomVerificationStatus() });

      const offering = randomOffering();
      if (!offering.hasOffering) continue;
      offeringRows.push({
        lifter_id: id,
        title: 'Scale test offering',
        category: OFFERING_CATEGORIES[Math.floor(Math.random() * OFFERING_CATEGORIES.length)],
        duration_minutes: 30,
        price_inr: randomPriceInr(),
        description: 'seeded for scale validation',
        delivery_format: 'video_call' as const,
        is_active: offering.isActive,
        approval_status: offering.approvalStatus,
      });
    }

    await db.insert(users).values(userRows as never);
    await db.insert(profiles).values(profileRows as never);
    if (skillRows.length > 0) await db.insert(lifterSkills).values(skillRows);
    await db.insert(verificationStatus).values(verificationRows as never);
    await db.insert(serviceOfferings).values(offeringRows as never);

    inserted += batchSize;
    console.log(`  ${inserted}/${N} Lifters seeded...`);
  }

  console.log('Done. Riser ID for test queries:', riserId);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
