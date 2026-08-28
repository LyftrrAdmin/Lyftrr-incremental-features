import { eq } from 'drizzle-orm';
import { plans } from '../schema/plans';
import type { DrizzleDB } from '../index';
import { invalidatePlanFeaturesCache } from '../../lib/plan-features';

// Discover has no Razorpay plan (it's free) — its definition lives here,
// not in Razorpay, so it can't be lost/skipped by seed-plans.ts's
// Razorpay-driven sync. This is the single owner of "what Discover looks
// like"; seed-plans.ts calls this instead of duplicating it.
//
// Every gate below is false, so deriveFeatureBullets() (lib/plan-feature-
// copy.ts) contributes nothing for Discover — this entire list is
// marketing_extras, not a gap in that derivation. "Basic roadmap
// (stage-level)" in particular is a real, qualitatively-limited capability
// that `roadmapDetail: false` can't itself express (it only says "no
// *detailed* roadmap", not "no roadmap at all") — hand-typed copy is the
// right call here, not a missing gate.
const DISCOVER_MARKETING_EXTRAS = [
  '3–4 trajectory previews',
  'Basic roadmap (stage-level)',
  'Browse verified Lifters',
  'No credit card required',
];

const DISCOVER_GATES = {
  lifterBooking: false,
  communityAccess: false,
  milestoneTracking: false,
  roiSummary: false,
  roadmapDetail: false,
  trajectoryDetail: false,
  trajectoryRefinement: false,
  pulseInsights: false,
} as const;

/**
 * Idempotently guarantees the free Discover plan exists and is active. Run
 * on every deploy (see db/bootstrap/index.ts) so a fresh/reset environment
 * never ends up with no Discover row — new-signup gating would otherwise
 * fall through to lib/plan-features.ts's fail-closed default by accident
 * rather than by an explicit, intentional row.
 *
 * Insert-only (onConflictDoNothing), deliberately not an upsert: once the
 * row exists, an admin may have edited its gates/limits via PATCH
 * /api/admin/plans/discover (routes/admin/plans.ts) — running on every
 * deploy must never silently revert that back to these hardcoded defaults.
 */
export async function ensureDiscoverPlan(db: DrizzleDB): Promise<void> {
  const inserted = await db
    .insert(plans)
    .values({
      slug: 'discover',
      display_name: 'Discover',
      price_inr: 0,
      session_limit: 1,
      marketing_extras: DISCOVER_MARKETING_EXTRAS,
      gates: DISCOVER_GATES,
      refinement_limit: 0,
      refinement_cooldown_days: 0,
      pulse_insights_per_week: 0,
      razorpay_plan_id: null,
      is_active: true,
    })
    .onConflictDoNothing()
    .returning({ slug: plans.slug });

  let changed = inserted.length > 0;

  // The row already existed (fresh insert above no-opped) — narrow, one-time
  // self-heal for an environment whose discover row predates the
  // marketing_extras column: only backfill when it's still empty, so an
  // admin's own edit via PATCH /api/admin/plans/discover is never overwritten.
  if (!changed) {
    const [existing] = await db
      .select({ marketing_extras: plans.marketing_extras })
      .from(plans)
      .where(eq(plans.slug, 'discover'))
      .limit(1);
    if (existing && existing.marketing_extras.length === 0) {
      await db
        .update(plans)
        .set({ marketing_extras: DISCOVER_MARKETING_EXTRAS })
        .where(eq(plans.slug, 'discover'));
      changed = true;
    }
  }

  // Only an actual write skips this — a fresh insert or a self-heal backfill
  // means whatever was cached (e.g. a stale "no discover row"/empty-extras
  // state) is now wrong, so bust it rather than waiting out the 1-hour TTL.
  if (changed) {
    await invalidatePlanFeaturesCache();
  }
}
