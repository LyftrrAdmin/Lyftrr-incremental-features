/**
 * Syncs Razorpay plans → DB. Idempotent (safe to re-run on every deploy).
 * Run: npx ts-node -r tsconfig-paths/register apps/backend/src/db/scripts/seed-plans.ts
 *
 * Prerequisites: run provision-razorpay-plans.ts first to create plans in Razorpay
 * with notes.slug and notes.session_limit set.
 *
 * Plan versioning: if a slug has multiple Razorpay plans (price changed),
 * the most recently created one becomes is_active=true; older ones is_active=false.
 * Existing subscribers remain on their original plan in Razorpay — no impact.
 *
 * Only RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET + DATABASE_URL are needed.
 * Switching test ↔ live is a key swap — no code changes.
 *
 * Feature highlights live in apps/frontend/src/config/pricing.ts (UI copy, not billing data).
 * Duplicated here until @lyftrr/config shared package is extracted (ssot-gaps.md S3).
 */
import 'dotenv/config';
import Razorpay from 'razorpay';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { plans } from '../schema/plans';

// Feature bullets are UI copy — canonical source is apps/frontend/src/config/pricing.ts.
// Keep in sync until @lyftrr/config shared package is extracted (ssot-gaps.md S3).
const PLAN_FEATURES: Record<string, string[]> = {
  'discover': [
    '3–4 trajectory previews',
    'Basic roadmap (stage-level)',
    'Browse verified Lifters',
    'No credit card required',
  ],
  'rise-monthly': [
    'Full trajectory details + ROI',
    'Detailed adaptive roadmap',
    'Refine trajectory (5/month)',
    'Priority Lifter matching',
    '30-day money-back guarantee',
  ],
  'rise-yearly': [
    'Full trajectory details + ROI',
    'Detailed adaptive roadmap',
    'Refine trajectory (5/month)',
    'Priority Lifter matching',
    '30-day money-back guarantee',
    '~40% off vs monthly',
  ],
  'accelerate-monthly': [
    'Everything in Rise',
    'Unlimited trajectory refinements',
    '2 free Lifter sessions/month',
    'Pulse insights (weekly)',
    '1-on-1 onboarding call',
  ],
  'accelerate-yearly': [
    'Everything in Rise',
    'Unlimited trajectory refinements',
    '2 free Lifter sessions/month',
    'Pulse insights (weekly)',
    '1-on-1 onboarding call',
    '~40% off vs monthly',
  ],
};

// Fallback: plans created before the notes.slug convention map by display name.
// Keys are lowercase Razorpay item.name values; values are our canonical slugs.
const NAME_TO_SLUG: Record<string, string> = {
  'rise monthly':        'rise-monthly',
  'rise monthly plan':   'rise-monthly',
  'rise yearly':         'rise-yearly',
  'rise yearly plan':    'rise-yearly',
  'accelerate monthly':  'accelerate-monthly',
  'accelerate yearly':   'accelerate-yearly',
};

// Session limits for plans that predate the notes.session_limit convention.
const SLUG_SESSION_LIMIT: Record<string, number | null> = {
  'discover':            1,
  'rise-monthly':        4,
  'rise-yearly':         4,
  'accelerate-monthly':  null, // unlimited
  'accelerate-yearly':   null, // unlimited
};

interface RazorpayPlan {
  id:         string;
  item:       { name: string; amount: number; currency: string };
  period:     string;
  interval:   number;
  created_at: number; // Unix timestamp — used to pick latest version per slug
  notes?:     Record<string, string>;
}

function parseSessionLimit(value: string | undefined, slug: string): number | null {
  if (value && value !== 'unlimited') {
    const n = parseInt(value, 10);
    if (!isNaN(n)) return n;
  }
  // Fall back to hardcoded limit for plans that predate the notes convention
  return slug in SLUG_SESSION_LIMIT ? SLUG_SESSION_LIMIT[slug]! : null;
}

async function main() {
  const keyId     = process.env['RAZORPAY_KEY_ID'];
  const keySecret = process.env['RAZORPAY_KEY_SECRET'];
  const dbUrl     = process.env['DATABASE_URL'];

  if (!dbUrl)                throw new Error('DATABASE_URL is required');
  if (!keyId || !keySecret)  throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required');

  const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
  const { items } = await rzp.plans.all({ count: 100 }) as { items: RazorpayPlan[] };
  console.log(`[seed-plans] fetched ${items.length} plans from Razorpay`);

  const pool = new Pool({ connectionString: dbUrl });
  const db   = drizzle(pool);

  // Always upsert Discover (free plan — no Razorpay plan exists for it)
  await db.insert(plans).values({
    slug:             'discover',
    display_name:     'Discover',
    price_inr:        0,
    session_limit:    1,
    features:         PLAN_FEATURES['discover']!,
    razorpay_plan_id: null,
    is_active:        true,
  }).onConflictDoUpdate({
    target: plans.slug,
    set: {
      display_name:     'Discover',
      price_inr:        0,
      session_limit:    1,
      features:         PLAN_FEATURES['discover']!,
      razorpay_plan_id: null,
      is_active:        true,
    },
  });
  console.log('[seed-plans] upserted: discover');

  // Group plans by slug.
  // Primary source: notes.slug (set by admin UI / provision scripts).
  // Fallback: NAME_TO_SLUG map for plans created before the notes convention.
  const bySlug = new Map<string, RazorpayPlan[]>();
  for (const plan of items) {
    const slug = plan.notes?.['slug'] ?? NAME_TO_SLUG[plan.item.name.toLowerCase()];
    if (!slug) {
      console.warn(`[seed-plans] skipping "${plan.item.name}" (${plan.id}) — no slug mapping`);
      continue;
    }
    if (!PLAN_FEATURES[slug]) {
      console.warn(`[seed-plans] skipping "${plan.item.name}" (${plan.id}) — no feature config for slug "${slug}"`);
      continue;
    }
    const group = bySlug.get(slug) ?? [];
    group.push(plan);
    bySlug.set(slug, group);
  }

  let synced = 0;
  for (const [slug, slugPlans] of bySlug) {
    // Sort newest first — the latest version is the active plan
    slugPlans.sort((a, b) => b.created_at - a.created_at);

    for (let i = 0; i < slugPlans.length; i++) {
      const plan     = slugPlans[i]!;
      const isActive = i === 0; // only the newest version is active
      const priceInr = Math.round(plan.item.amount / 100);
      const features = PLAN_FEATURES[slug]!;
      const sessionLimit = parseSessionLimit(plan.notes?.['session_limit'], slug);

      await db.insert(plans).values({
        slug,
        display_name:     plan.item.name,
        price_inr:        priceInr,
        session_limit:    sessionLimit,
        features,
        razorpay_plan_id: plan.id,
        is_active:        isActive,
      }).onConflictDoUpdate({
        target: plans.slug,
        set: {
          display_name:     plan.item.name,
          price_inr:        priceInr,
          session_limit:    sessionLimit,
          features,
          razorpay_plan_id: plan.id,
          is_active:        isActive,
        },
      });

      const tag = isActive ? 'active' : 'grandfathered';
      console.log(`[seed-plans] upserted: ${slug} (${plan.id}) ₹${priceInr} [${tag}]`);
      synced++;
    }
  }

  console.log(`[seed-plans] done — discover + ${synced} Razorpay plans synced`);
  await pool.end();
}

main().catch(err => {
  console.error('[seed-plans] failed', err);
  process.exit(1);
});
