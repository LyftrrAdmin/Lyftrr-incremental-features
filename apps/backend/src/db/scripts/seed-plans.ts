/**
 * Seed the plans table with the three Lyftrr tiers.
 * Idempotent: INSERT ... ON CONFLICT DO NOTHING
 * Run: npx ts-node apps/backend/src/db/scripts/seed-plans.ts
 */
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { plans } from '../schema/plans';
import { sql } from 'drizzle-orm';

async function main() {
  const pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
  const db = drizzle(pool);

  const rows = [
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
      slug: 'rise',
      display_name: 'Rise',
      price_inr: 599,
      session_limit: 5,
      features: [
        'Full trajectory details + ROI',
        'Detailed adaptive roadmap',
        'Refine trajectory (5/month)',
        'Priority Lifter matching',
        '30-day money-back guarantee',
      ],
      razorpay_plan_id: process.env['RAZORPAY_PLAN_ID_RISE'] ?? null,
      is_active: true,
    },
    {
      slug: 'accelerate',
      display_name: 'Accelerate',
      price_inr: 999,
      session_limit: null,
      features: [
        'Everything in Rise',
        'Unlimited trajectory refinements',
        '2 free Lifter sessions/month',
        'Pulse insights (weekly)',
        '1-on-1 onboarding call',
      ],
      razorpay_plan_id: process.env['RAZORPAY_PLAN_ID_ACCELERATE'] ?? null,
      is_active: true,
    },
  ];

  for (const row of rows) {
    await db
      .insert(plans)
      .values(row as typeof plans.$inferInsert)
      .onConflictDoNothing();
  }

  console.log('[seed-plans] done — 3 plans seeded');
  await pool.end();
}

main().catch((err) => {
  console.error('[seed-plans] failed', err);
  process.exit(1);
});
