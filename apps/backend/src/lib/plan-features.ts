/**
 * Single source of truth for what a plan tier unlocks — booleans (`gates`)
 * and numeric quotas (`session_limit`, `refinement_limit`, etc.) — read from
 * the `plans` DB table instead of scattered `plan === 'accelerate'`/
 * `'discover'` checks. Cached in Redis (same pattern/TTL as
 * routes/payments.ts's GET /api/payments/plans) since `plans` has only 5
 * rows and changes maybe a handful of times ever — no meaningful per-request
 * DB cost either way, this just avoids a redundant query on every call.
 *
 * Replaced 2026-08-26: `computeBookable()` (connect-lifters.service.ts,
 * hardcoded `plan === 'accelerate'`), `PLAN_LIMITS` (@lyftrr/constants), and
 * ~13 other `plan === 'discover'`/`'accelerate'` checks across dashboard,
 * ROI, roadmap, trajectory, and Pulse code. See DRIFT-066 for why gating
 * booking behind Accelerate specifically was wrong: in PROD, Accelerate has
 * no Razorpay plan today (intentionally not sold there — see seed-plans.ts's
 * comment; this is a per-environment fact, not universal), so hardcoding a
 * real feature behind it made that feature permanently unreachable for every
 * PROD user — the actual product spec (specs/006-ai-payments-
 * gamification/spec.md) describes tiered quotas (Discover 1, Rise 4-5,
 * Accelerate unlimited), not an Accelerate-exclusive gate.
 */
import { getDb } from '../db';
import { plans, type PlanGateFlags } from '../db/schema/plans';
import { getRedisClient } from './redis';
import { PLAN_TIERS, type PlanTier } from '@lyftrr/constants';

const CACHE_KEY = 'plan-features:v1';
const CACHE_TTL_SEC = 60 * 60; // 1 hour — same convention as payments:plans:v1

// `plans` rows are keyed by billing slug (rise-monthly/rise-yearly, etc.),
// but gates/quotas are a property of the base TIER, not the billing period —
// seed-plans.ts already writes the identical value to both monthly/yearly
// rows of a tier (same convention session_limit used before this module
// existed), so reading the -monthly row is a safe, canonical representative
// for the whole tier. Discover has no billing-period split.
const CANONICAL_SLUG: Record<PlanTier, string> = {
  discover: 'discover',
  rise: 'rise-monthly',
  accelerate: 'accelerate-monthly',
};

interface PlanRow {
  session_limit: number | null;
  gates: PlanGateFlags;
  refinement_limit: number | null;
  refinement_cooldown_days: number;
  pulse_insights_per_week: number | null;
}

// Fallback when a tier has no corresponding `plans` row — a real, expected
// per-environment state, not just a "shouldn't happen" edge case: seed-
// plans.ts only ever writes a row for a slug that actually exists in that
// environment's own Razorpay account (Razorpay is the source of truth,
// deliberately not hardcoded here — different environments can genuinely
// have different plans; e.g. PROD's Razorpay account has no Accelerate plan
// today, so `accelerate` correctly has no row there, while a dev/staging
// Razorpay account with a real Accelerate plan would get a real row with
// real gates via the exact same generic loop). A gating function must never
// silently grant access on a missing row either way — fail closed, not open.
const SAFE_DEFAULT: PlanRow = {
  session_limit: 0,
  gates: {
    lifterBooking: false, communityAccess: false, milestoneTracking: false,
    roiSummary: false, roadmapDetail: false, trajectoryDetail: false,
    trajectoryRefinement: false, pulseInsights: false,
  },
  refinement_limit: 0,
  refinement_cooldown_days: 0,
  pulse_insights_per_week: 0,
};

let memoCache: { at: number; bySlug: Record<string, PlanRow> } | null = null;
const MEMO_TTL_MS = 30_000; // short in-process memo on top of Redis, avoids a Redis round-trip on every call within the same request burst

async function loadAllPlans(): Promise<Record<string, PlanRow>> {
  if (memoCache && Date.now() - memoCache.at < MEMO_TTL_MS) {
    return memoCache.bySlug;
  }

  const redis = getRedisClient();
  const cached = await redis.get(CACHE_KEY);
  if (cached) {
    const bySlug = JSON.parse(cached) as Record<string, PlanRow>;
    memoCache = { at: Date.now(), bySlug };
    return bySlug;
  }

  const db = getDb();
  const rows = await db.select({
    slug: plans.slug,
    session_limit: plans.session_limit,
    gates: plans.gates,
    refinement_limit: plans.refinement_limit,
    refinement_cooldown_days: plans.refinement_cooldown_days,
    pulse_insights_per_week: plans.pulse_insights_per_week,
  }).from(plans);

  const bySlug: Record<string, PlanRow> = {};
  for (const row of rows) {
    bySlug[row.slug] = {
      session_limit: row.session_limit,
      gates: row.gates,
      refinement_limit: row.refinement_limit,
      refinement_cooldown_days: row.refinement_cooldown_days,
      pulse_insights_per_week: row.pulse_insights_per_week,
    };
  }

  await redis.set(CACHE_KEY, JSON.stringify(bySlug), 'EX', CACHE_TTL_SEC);
  memoCache = { at: Date.now(), bySlug };
  return bySlug;
}

// Same cache key routes/payments.ts's GET /api/payments/plans uses — that
// endpoint feeds the real pricing page, and was never invalidated on an
// admin write either (a pre-existing gap, not introduced here). Clearing
// both from one call keeps every plan-data consumer in sync on one edit.
const PAYMENTS_PLANS_CACHE_KEY = 'payments:plans:v1';

/** Invalidate the cache — call after any admin write to the `plans` table
 * (routes/admin/plans.ts) so a plan-feature change takes effect without
 * waiting out the full TTL. */
export async function invalidatePlanFeaturesCache(): Promise<void> {
  memoCache = null;
  await getRedisClient().del(CACHE_KEY, PAYMENTS_PLANS_CACHE_KEY);
}

async function getPlanRow(tier: PlanTier): Promise<PlanRow> {
  const bySlug = await loadAllPlans();
  return bySlug[CANONICAL_SLUG[tier]] ?? SAFE_DEFAULT;
}

export type PlanFeatureKey = keyof PlanGateFlags;

export async function hasFeature(tier: PlanTier, feature: PlanFeatureKey): Promise<boolean> {
  const row = await getPlanRow(tier);
  return row.gates[feature];
}

/**
 * The lowest tier above `currentTier` (in PLAN_TIERS order) whose gates
 * unlock `feature` — or `null` if it's already unlocked, or no higher tier
 * grants it. Lets "X unlocks on the Y plan" copy stay correct if which tier
 * grants a feature ever changes, instead of a hand-typed plan name drifting
 * out of sync with the actual `plans` table gates (see DRIFT-094 family).
 */
export async function tierThatUnlocks(feature: PlanFeatureKey, currentTier: PlanTier): Promise<PlanTier | null> {
  const higherTiers = PLAN_TIERS.slice(PLAN_TIERS.indexOf(currentTier) + 1);
  for (const tier of higherTiers) {
    if (await hasFeature(tier, feature)) return tier;
  }
  return null;
}

export async function getSessionLimit(tier: PlanTier): Promise<number | null> {
  return (await getPlanRow(tier)).session_limit;
}

export async function getRefinementLimit(tier: PlanTier): Promise<number | null> {
  return (await getPlanRow(tier)).refinement_limit;
}

export async function getRefinementCooldownDays(tier: PlanTier): Promise<number> {
  return (await getPlanRow(tier)).refinement_cooldown_days;
}

export async function getPulseInsightsPerWeek(tier: PlanTier): Promise<number | null> {
  return (await getPlanRow(tier)).pulse_insights_per_week;
}

/** Quota check combining the plan's session_limit with how many the Riser
 * has actually booked this calendar month. `null` limit = unlimited. This is
 * the enforcement `computeBookable()` never had — it was a binary
 * accelerate-only gate with no counting at all. */
export async function canBookAnotherSession(tier: PlanTier, sessionsBookedThisMonth: number): Promise<boolean> {
  if (!(await hasFeature(tier, 'lifterBooking'))) return false;
  const limit = await getSessionLimit(tier);
  if (limit === null) return true; // unlimited
  return sessionsBookedThisMonth < limit;
}
