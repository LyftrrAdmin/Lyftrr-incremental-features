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
import type { RoleResolutionMeta } from '../schema/profiles';

const N = Number(process.argv[2] ?? 5000);
const BATCH = 1000;

const TRACKS = [
  'product_ic_eng',
  'product_ic_pm',
  'product_ic_design',
  'product_ic_data',
  'product_ic_sales',
] as const;
type Track = (typeof TRACKS)[number];

// Skills correlated with track/category, not picked uniformly at random — a real
// Lifter on the sales track has sales skills, not a random bag including e.g.
// system_design. Each track's list is itself split popular-first/rare-tail (first ~3
// entries picked more often) so within-track skew still exists, mirroring the real
// platform's likely distribution (a few core skills most people on a track have, a
// longer tail of specializations).
const TRACK_SKILLS: Record<Track, string[]> = {
  product_ic_eng: [
    'python',
    'sql',
    'javascript',
    'system_design',
    'react',
    'typescript',
    'nodejs',
    'cloud_aws',
    'cloud_gcp',
    'devops',
    'api_design',
    'golang',
    'java',
    'machine_learning',
  ],
  product_ic_pm: [
    'product_management',
    'project_management',
    'stakeholder_mgmt',
    'strategic_thinking',
    'analytics_thinking',
    'data_analysis',
    'decision_making',
    'business_dev',
  ],
  product_ic_design: [
    'ux_design',
    'creativity',
    'writing',
    'collaboration',
    'critical_thinking',
  ],
  product_ic_data: [
    'data_analysis',
    'analytics_thinking',
    'sql',
    'python',
    'machine_learning',
    'critical_thinking',
  ],
  product_ic_sales: [
    'b2b_sales',
    'negotiation',
    'networking',
    'growth_hacking',
    'marketing',
    'fundraising',
    'startup_advice',
    'public_speaking',
  ],
};

// Cross-cutting soft skills / domain tags any track can realistically pick up
// regardless of specialization — mixed in occasionally, never the majority of a
// Lifter's skill set.
const CROSS_CUTTING_SKILLS = [
  'communication',
  'adaptability',
  'collaboration',
  'emotional_intelligence',
  'interview_prep',
  'mentoring',
  'problem_solving',
  'resilience',
  'resume_review',
  'team_leadership',
  'time_management',
  'career_transitions',
  'change_management',
  'ecommerce',
  'edtech',
  'fintech',
  'healthtech',
  'saas',
];
const EXPERIENCE_BANDS = ['0-2', '3-5', '6-10', '10-15', '15+'] as const;
const INDUSTRIES = ['Technology', 'Hospitality', 'Healthcare', 'Finance', 'Entertainment'];
const OFFERING_CATEGORIES = [
  'resume_review',
  'mock_interview',
  'career_guidance',
  'skill_coaching',
  'networking',
  'portfolio_review',
  'salary_negotiation',
] as const;

function randomPriceInr(): number {
  // Skewed toward the lower/mid range, with a long tail up to 30,000 — mirrors the
  // real price-slider range seen in the Connect filters (₹100–₹30,100+).
  const bands = [500, 1000, 1500, 2000, 3000, 5000, 8000, 15000, 30000];
  return bands[Math.floor(Math.random() ** 2 * bands.length)];
}

function weightedPick<T extends string>(weights: [T, number][]): T {
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  let roll = Math.random() * total;
  for (const [value, w] of weights) {
    if (roll < w) return value;
    roll -= w;
  }
  return weights[weights.length - 1][0];
}

// Eligibility mix — mirrors the real platform, where not every signed-up Lifter is
// actually approved + bookable yet. Without this, every seeded Lifter would trivially
// pass the eligibility join, testing only the "nothing gets filtered out" happy path.
function randomVerificationStatus() {
  return weightedPick<'approved' | 'pending' | 'under_review' | 'rejected'>([
    ['approved', 70],
    ['pending', 15],
    ['under_review', 8],
    ['rejected', 7],
  ]);
}

function randomOffering(): { hasOffering: boolean; isActive: boolean; approvalStatus: 'pending' | 'approved' | 'rejected' } {
  // 10% of Lifters have no offering at all yet (just signed up, haven't set one up).
  if (Math.random() < 0.1) return { hasOffering: false, isActive: false, approvalStatus: 'pending' };
  const approvalStatus = weightedPick<'pending' | 'approved' | 'rejected'>([
    ['approved', 80],
    ['pending', 15],
    ['rejected', 5],
  ]);
  // Active can be toggled off independently, even on an approved offering.
  const isActive = approvalStatus === 'approved' ? Math.random() < 0.9 : true;
  return { hasOffering: true, isActive, approvalStatus };
}

// Picks a realistic skill set for a Lifter on the given track: most skills come from
// that track's own coherent skill pool (further skewed toward its first few "core"
// entries), with a smaller chance of a cross-cutting soft skill mixed in — never a
// skill from an unrelated track (a sales Lifter never randomly gets system_design).
function pickSkills(track: Track): string[] {
  const count = 2 + Math.floor(Math.random() * 3); // 2-4 skills
  const trackPool = TRACK_SKILLS[track];
  const corePool = trackPool.slice(0, 3);
  const pool: string[] = [];
  for (let i = 0; i < count; i++) {
    const roll = Math.random();
    let source: string[];
    if (roll < 0.5) source = corePool; // core skills for this track — most common
    else if (roll < 0.8) source = trackPool; // any track skill, including the tail
    else source = CROSS_CUTTING_SKILLS; // occasional soft skill / domain tag
    pool.push(source[Math.floor(Math.random() * source.length)]);
  }
  return [...new Set(pool)];
}

function makeMeta(trackId: string, ordinal: number): RoleResolutionMeta {
  return {
    current: {
      levelId: `${trackId}.level_${ordinal}`,
      trackId,
      ordinal,
      canonicalTitle: `Level ${ordinal}`,
      confidence: 'high',
      method: 'alias_exact',
      score: 100,
      resolvedAt: new Date(0).toISOString(),
      inputHash: 'scale-test-seed',
    },
  };
}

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
