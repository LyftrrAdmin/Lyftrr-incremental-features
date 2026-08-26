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
import { plans, type PlanGateFlags } from '../schema/plans';

// Feature bullets are UI copy — canonical source is apps/frontend/src/config/pricing.ts.
// Keep in sync until @lyftrr/config shared package is extracted (ssot-gaps.md S3).
//
// accelerate-monthly/accelerate-yearly entries below (and in PLAN_GATES/
// SLUG_REFINEMENT_LIMIT/etc. further down) exist so this script is ready to
// sync a real Accelerate plan the moment one exists in whichever
// environment's Razorpay account it's run against — Razorpay stays the
// single source of truth per environment, deliberately not hardcoded here.
// PROD's Razorpay account has no Accelerate plan today (product decision
// 2026-08-26, see DRIFT-066 — not selling it there), so this loop correctly
// never writes an accelerate-monthly/yearly row when run against PROD. A
// dev/staging Razorpay account that DOES have a real Accelerate plan will
// get a real row from this exact same generic loop, no special-casing
// needed — that's the point of keeping these entries rather than deleting
// them just because PROD doesn't need them right now.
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

// Boolean feature gates per slug — the actual enforcement data. Previously
// hardcoded as scattered `plan === 'accelerate'`/`'discover'` checks across
// ~15 call sites (services/connect-lifters.service.ts, sessions.service.ts,
// routes/dashboard.ts, services/dashboard.service.ts, roi.service.ts,
// roadmap.service.ts, trajectory.service.ts, trajectory-job-processor.ts,
// pulse.service.ts) — all now read this via lib/plan-features.ts instead.
// Booking is now Rise+ (quota-based via session_limit), not Accelerate-only —
// per product decision 2026-08-26: Accelerate is intentionally not sold
// (no Razorpay plan exists for it — see DRIFT-066), so gating a core feature
// behind it would make that feature permanently unreachable.
const PLAN_GATES: Record<string, PlanGateFlags> = {
  'discover': {
    lifterBooking: false, communityAccess: false, milestoneTracking: false,
    roiSummary: false, roadmapDetail: false, trajectoryDetail: false,
    trajectoryRefinement: false, pulseInsights: false,
  },
  'rise-monthly': {
    lifterBooking: true, communityAccess: false, milestoneTracking: true,
    roiSummary: true, roadmapDetail: true, trajectoryDetail: true,
    trajectoryRefinement: true, pulseInsights: true,
  },
  'rise-yearly': {
    lifterBooking: true, communityAccess: false, milestoneTracking: true,
    roiSummary: true, roadmapDetail: true, trajectoryDetail: true,
    trajectoryRefinement: true, pulseInsights: true,
  },
  'accelerate-monthly': {
    lifterBooking: true, communityAccess: true, milestoneTracking: true,
    roiSummary: true, roadmapDetail: true, trajectoryDetail: true,
    trajectoryRefinement: true, pulseInsights: true,
  },
  'accelerate-yearly': {
    lifterBooking: true, communityAccess: true, milestoneTracking: true,
    roiSummary: true, roadmapDetail: true, trajectoryDetail: true,
    trajectoryRefinement: true, pulseInsights: true,
  },
};

// Refinement quota + cooldown per slug — previously hardcoded as
// RISE_TOTAL/COOLDOWN_DAYS constants in services/trajectory-refinement.ts.
const SLUG_REFINEMENT_LIMIT: Record<string, number | null> = {
  'discover': 0, 'rise-monthly': 5, 'rise-yearly': 5,
  'accelerate-monthly': null, 'accelerate-yearly': null, // unlimited
};
const SLUG_REFINEMENT_COOLDOWN_DAYS: Record<string, number> = {
  'discover': 0, 'rise-monthly': 7, 'rise-yearly': 7,
  'accelerate-monthly': 0, 'accelerate-yearly': 0,
};

// Pulse-insights-per-week — previously libs/constants/src/auth.ts's
// PLAN_LIMITS.pulseInsightsPerWeek.
const SLUG_PULSE_INSIGHTS_PER_WEEK: Record<string, number | null> = {
  'discover': 0, 'rise-monthly': 3, 'rise-yearly': 3,
  'accelerate-monthly': null, 'accelerate-yearly': null, // unlimited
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
    gates:            PLAN_GATES['discover']!,
    refinement_limit: SLUG_REFINEMENT_LIMIT['discover']!,
    refinement_cooldown_days: SLUG_REFINEMENT_COOLDOWN_DAYS['discover']!,
    pulse_insights_per_week: SLUG_PULSE_INSIGHTS_PER_WEEK['discover']!,
    razorpay_plan_id: null,
    is_active:        true,
  }).onConflictDoUpdate({
    target: plans.slug,
    set: {
      display_name:     'Discover',
      price_inr:        0,
      session_limit:    1,
      features:         PLAN_FEATURES['discover']!,
      gates:            PLAN_GATES['discover']!,
      refinement_limit: SLUG_REFINEMENT_LIMIT['discover']!,
      refinement_cooldown_days: SLUG_REFINEMENT_COOLDOWN_DAYS['discover']!,
      pulse_insights_per_week: SLUG_PULSE_INSIGHTS_PER_WEEK['discover']!,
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
      const gates = PLAN_GATES[slug] ?? PLAN_GATES['discover']!; // safest default if a slug is somehow unmapped
      const refinementLimit = SLUG_REFINEMENT_LIMIT[slug] ?? 0;
      const refinementCooldownDays = SLUG_REFINEMENT_COOLDOWN_DAYS[slug] ?? 0;
      const pulseInsightsPerWeek = SLUG_PULSE_INSIGHTS_PER_WEEK[slug] ?? 0;

      await db.insert(plans).values({
        slug,
        display_name:     plan.item.name,
        price_inr:        priceInr,
        session_limit:    sessionLimit,
        features,
        gates,
        refinement_limit: refinementLimit,
        refinement_cooldown_days: refinementCooldownDays,
        pulse_insights_per_week: pulseInsightsPerWeek,
        razorpay_plan_id: plan.id,
        is_active:        isActive,
      }).onConflictDoUpdate({
        target: plans.slug,
        set: {
          display_name:     plan.item.name,
          price_inr:        priceInr,
          session_limit:    sessionLimit,
          features,
          gates,
          refinement_limit: refinementLimit,
          refinement_cooldown_days: refinementCooldownDays,
          pulse_insights_per_week: pulseInsightsPerWeek,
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
