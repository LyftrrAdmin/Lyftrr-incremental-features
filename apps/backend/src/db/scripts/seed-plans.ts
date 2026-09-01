/**
 * Syncs Razorpay plans → DB. Idempotent (safe to re-run on every deploy).
 * Run: npx ts-node -r tsconfig-paths/register apps/backend/src/db/scripts/seed-plans.ts
 *
 * Prerequisites: run provision-razorpay-plans.ts first to create plans in Razorpay
 * with notes.slug and notes.session_limit set.
 *
 * Plan versioning: if a slug has multiple Razorpay plans (price changed), only
 * the most recently created one is written to the DB (is_active=true) — plans.slug
 * is the table's primary key, so there is only ever one row per slug; older
 * versions are logged, not written. Existing subscribers remain on their
 * original plan in Razorpay regardless — this only affects what new signups see.
 *
 * Only RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET + DATABASE_URL are needed.
 * Switching test ↔ live is a key swap — no code changes.
 *
 * Pricing-page bullets are NOT written here anymore — GET /api/payments/plans
 * derives them fresh from `gates`/quotas (below) plus the `marketing_extras`
 * this script writes for the handful of bullets with no gate/quota backing.
 * See lib/plan-feature-copy.ts's deriveFeatureBullets().
 */
import 'dotenv/config';
import Razorpay from 'razorpay';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { plans, type PlanGateFlags } from '../schema/plans';
import { ensureDiscoverPlan } from '../bootstrap/ensure-discover-plan';
import { invalidatePlanFeaturesCache } from '../../lib/plan-features';

// Only the bullets with NO corresponding `gates`/quota entry live here —
// everything backed by a real gate or quota (trajectory detail, refinement
// count, Lifter session count, pulse insights, community access, ...) is
// derived fresh from PLAN_GATES/the quota maps below by
// lib/plan-feature-copy.ts's deriveFeatureBullets(), called from GET
// /api/payments/plans. This is what's actually written to the new
// `marketing_extras` column — never `features` (see that column's comment;
// it's vestigial now). Keeping only non-enforceable copy here is what makes
// it impossible for this list to silently contradict a gate the way the old
// `features` list did (e.g. it once claimed "2 free Lifter sessions/month"
// for accelerate while session_limit was actually unlimited).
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
// 'discover' is intentionally absent from every map below — it has no
// Razorpay plan (it's free) and is never in this script's Razorpay-driven
// loop. Its definition lives solely in bootstrap/ensure-discover-plan.ts,
// called from main() below.
const PLAN_MARKETING_EXTRAS: Record<string, string[]> = {
  'rise-monthly': [
    '30-day money-back guarantee',
  ],
  'rise-yearly': [
    '30-day money-back guarantee',
    '~40% off vs monthly',
  ],
  'accelerate-monthly': [
    '1-on-1 onboarding call',
  ],
  'accelerate-yearly': [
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
  'rise-monthly': 5, 'rise-yearly': 5,
  'accelerate-monthly': null, 'accelerate-yearly': null, // unlimited
};
const SLUG_REFINEMENT_COOLDOWN_DAYS: Record<string, number> = {
  'rise-monthly': 7, 'rise-yearly': 7,
  'accelerate-monthly': 0, 'accelerate-yearly': 0,
};

// Pulse-insights-per-week — previously libs/constants/src/auth.ts's
// PLAN_LIMITS.pulseInsightsPerWeek.
const SLUG_PULSE_INSIGHTS_PER_WEEK: Record<string, number | null> = {
  'rise-monthly': 3, 'rise-yearly': 3,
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

  // Discover's definition lives in bootstrap/ensure-discover-plan.ts (also
  // run automatically on every deploy — see db/bootstrap/index.ts). Insert-
  // only there, so re-running this script never reverts an admin's edits.
  await ensureDiscoverPlan(db);
  console.log('[seed-plans] ensured: discover');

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
    if (!PLAN_GATES[slug]) {
      console.warn(`[seed-plans] skipping "${plan.item.name}" (${plan.id}) — no gate config for slug "${slug}"`);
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
      const marketingExtras = PLAN_MARKETING_EXTRAS[slug] ?? [];
      const sessionLimit = parseSessionLimit(plan.notes?.['session_limit'], slug);
      // Safest default if a slug is somehow unmapped — matches the schema
      // column's own all-false default (db/schema/plans.ts), never PLAN_GATES
      // for a slug that doesn't have an entry.
      const gates = PLAN_GATES[slug] ?? {
        lifterBooking: false, communityAccess: false, milestoneTracking: false,
        roiSummary: false, roadmapDetail: false, trajectoryDetail: false,
        trajectoryRefinement: false, pulseInsights: false,
      };
      // `?? 0` would be wrong here: these maps use an explicit `null` to mean
      // "unlimited" (see their own comments), and `??` treats that `null` the
      // same as a missing key — silently turning "unlimited" into "blocked
      // entirely" for every mapped slug. Only fall back to 0 when the slug
      // genuinely isn't in the map at all.
      const refinementLimit = slug in SLUG_REFINEMENT_LIMIT ? SLUG_REFINEMENT_LIMIT[slug]! : 0;
      const refinementCooldownDays = SLUG_REFINEMENT_COOLDOWN_DAYS[slug] ?? 0;
      const pulseInsightsPerWeek = slug in SLUG_PULSE_INSIGHTS_PER_WEEK ? SLUG_PULSE_INSIGHTS_PER_WEEK[slug]! : 0;

      // plans.slug is the table's primary key — there is only ever one row
      // per slug. Only the newest version (i === 0) is written; an older
      // version is left alone (existing subscribers keep referencing their
      // original Razorpay plan object regardless — this DB row only affects
      // what *new* signups see). Writing i > 0 here would overwrite the
      // just-written active row with older data, since both target the same
      // primary key — that was a real bug (fixed 2026-08-26).
      if (!isActive) {
        console.log(`[seed-plans] skipping older Razorpay plan for "${slug}" (${plan.id}, ₹${priceInr}) — not written to DB, only the newest version is tracked`);
        continue;
      }

      await db.insert(plans).values({
        slug,
        display_name:     plan.item.name,
        price_inr:        priceInr,
        session_limit:    sessionLimit,
        marketing_extras: marketingExtras,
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
          marketing_extras: marketingExtras,
          gates,
          refinement_limit: refinementLimit,
          refinement_cooldown_days: refinementCooldownDays,
          pulse_insights_per_week: pulseInsightsPerWeek,
          razorpay_plan_id: plan.id,
          is_active:        isActive,
        },
      });

      console.log(`[seed-plans] upserted: ${slug} (${plan.id}) ₹${priceInr} [active]`);
      synced++;
    }
  }

  // Bust the Redis cache (both lib/plan-features.ts's and GET /api/payments/plans')
  // so a manual re-run's changes are live immediately, not after the 1-hour TTL —
  // this script writes to the same `plans` table the running API reads from.
  await invalidatePlanFeaturesCache();

  console.log(`[seed-plans] done — discover + ${synced} Razorpay plans synced`);
  await pool.end();
}

main().catch(err => {
  console.error('[seed-plans] failed', err);
  process.exit(1);
});
