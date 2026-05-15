/**
 * Seed the plans table with all Lyftrr tiers.
 * Idempotent: INSERT ... ON CONFLICT DO UPDATE (safe to re-run)
 * Run: npx ts-node -r tsconfig-paths/register apps/backend/src/db/scripts/seed-plans.ts
 */
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { plans } from '../schema/plans';

// Razorpay plan IDs (test mode) — update with live IDs before production
const RAZORPAY_PLAN_IDS = {
  'rise-monthly':       'plan_ShJvtEwHovCfjt',
  'rise-yearly':        'plan_ShJvR4moGsc5iF',
  'accelerate-monthly': 'plan_ShJxb6k5iJ4ia4',
  'accelerate-yearly':  'plan_ShJy3RG62KqqMd',
};

const PLAN_ROWS: (typeof plans.$inferInsert)[] = [
  {
    slug: 'discover',
    display_name: 'Discover',
    price_inr: 0,
    session_limit: 1,
    features: [
      '3–4 trajectory previews',
      'Basic roadmap (stage-level)',
      'Browse verified Lifters',
      'No credit card required',
    ],
    razorpay_plan_id: null,
    is_active: true,
  },
  {
    slug: 'rise-monthly',
    display_name: 'Rise (Monthly)',
    price_inr: 499,
    session_limit: 5,
    features: [
      'Full trajectory details + ROI',
      'Detailed adaptive roadmap',
      'Refine trajectory (5/month)',
      'Priority Lifter matching',
      '30-day money-back guarantee',
    ],
    razorpay_plan_id: RAZORPAY_PLAN_IDS['rise-monthly'],
    is_active: true,
  },
  {
    slug: 'rise-yearly',
    display_name: 'Rise (Yearly)',
    price_inr: 3588,
    session_limit: 5,
    features: [
      'Full trajectory details + ROI',
      'Detailed adaptive roadmap',
      'Refine trajectory (5/month)',
      'Priority Lifter matching',
      '30-day money-back guarantee',
      '~40% off vs monthly',
    ],
    razorpay_plan_id: RAZORPAY_PLAN_IDS['rise-yearly'],
    is_active: true,
  },
  {
    slug: 'accelerate-monthly',
    display_name: 'Accelerate (Monthly)',
    price_inr: 999,
    session_limit: null,
    features: [
      'Everything in Rise',
      'Unlimited trajectory refinements',
      '2 free Lifter sessions/month',
      'Pulse insights (weekly)',
      '1-on-1 onboarding call',
    ],
    razorpay_plan_id: RAZORPAY_PLAN_IDS['accelerate-monthly'],
    is_active: true,
  },
  {
    slug: 'accelerate-yearly',
    display_name: 'Accelerate (Yearly)',
    price_inr: 5994,
    session_limit: null,
    features: [
      'Everything in Rise',
      'Unlimited trajectory refinements',
      '2 free Lifter sessions/month',
      'Pulse insights (weekly)',
      '1-on-1 onboarding call',
      '~40% off vs monthly',
    ],
    razorpay_plan_id: RAZORPAY_PLAN_IDS['accelerate-yearly'],
    is_active: true,
  },
];

async function main() {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) throw new Error('DATABASE_URL env var is required');

  const pool = new Pool({ connectionString });
  const db = drizzle(pool);

  for (const row of PLAN_ROWS) {
    await db
      .insert(plans)
      .values(row)
      .onConflictDoUpdate({
        target: plans.slug,
        set: {
          display_name:     row.display_name,
          price_inr:        row.price_inr,
          session_limit:    row.session_limit,
          features:         row.features,
          razorpay_plan_id: row.razorpay_plan_id,
          is_active:        row.is_active,
        },
      });
    console.log(`[seed-plans] upserted: ${row.slug}`);
  }

  console.log('[seed-plans] done — 5 plans seeded');
  await pool.end();
}

main().catch((err) => {
  console.error('[seed-plans] failed', err);
  process.exit(1);
});
