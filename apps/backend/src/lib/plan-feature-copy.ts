import type { PlanGateFlags } from '../db/schema/plans';

export interface PlanQuotas {
  session_limit: number | null;
  refinement_limit: number | null;
  pulse_insights_per_week: number | null;
}

function pluralize(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

/**
 * Derives a plan's pricing-page bullet list from its actual enforced gates
 * and quotas — the same data `lib/plan-features.ts`'s `hasFeature()` reads —
 * instead of a hand-typed string that can silently drift from what's really
 * enforced (see `plans.features`'s own comment for a concrete case of that
 * having already happened). A gate that's `false` contributes no bullet;
 * a quota-aware gate renders "Unlimited ..." for `null`, otherwise the count.
 *
 * Order is fixed and deterministic — not derived from object key order —
 * so the pricing page's bullet order never changes just because the `gates`
 * JSON happens to serialize differently.
 */
export function deriveFeatureBullets(gates: PlanGateFlags, quotas: PlanQuotas): string[] {
  const bullets: string[] = [];

  if (gates.trajectoryDetail) bullets.push('Full trajectory details');
  if (gates.roadmapDetail) bullets.push('Detailed adaptive roadmap');
  if (gates.roiSummary) bullets.push('ROI & career value tracking');
  if (gates.milestoneTracking) bullets.push('Milestone tracking');

  if (gates.trajectoryRefinement) {
    bullets.push(
      quotas.refinement_limit === null
        ? 'Unlimited trajectory refinements'
        : `Refine trajectory (${quotas.refinement_limit}/month)`,
    );
  }

  if (gates.lifterBooking) {
    bullets.push(
      quotas.session_limit === null
        ? 'Unlimited Lifter sessions'
        : `${pluralize(quotas.session_limit, 'Lifter session')}/month`,
    );
  }

  if (gates.pulseInsights) {
    bullets.push(
      quotas.pulse_insights_per_week === null
        ? 'Unlimited pulse insights'
        : `${pluralize(quotas.pulse_insights_per_week, 'pulse insight')}/week`,
    );
  }

  if (gates.communityAccess) bullets.push('Community access');

  return bullets;
}

const TIER_ORDER = ['discover', 'rise', 'accelerate'] as const;

const GATE_CAPABILITY_LABELS: ReadonlyArray<{ key: keyof PlanGateFlags; label: string }> = [
  { key: 'trajectoryDetail', label: 'Full trajectory details' },
  { key: 'roadmapDetail', label: 'Detailed adaptive roadmap' },
  { key: 'roiSummary', label: 'ROI & career value tracking' },
  { key: 'milestoneTracking', label: 'Milestone tracking' },
  { key: 'trajectoryRefinement', label: 'Trajectory refinement' },
  { key: 'lifterBooking', label: 'Lifter session booking' },
  { key: 'pulseInsights', label: 'Pulse insights' },
  { key: 'communityAccess', label: 'Community access' },
];

/** Slug with '-monthly'/'-yearly' stripped (e.g. 'rise-monthly' -> 'rise'). */
export function baseTier(slug: string): string {
  return slug.replace(/-monthly$|-yearly$/, '');
}

/** The next tier up from `tier` in the fixed pricing ladder, or `null` for
 * the top tier (or an unrecognized one). */
export function nextTierUp(tier: string): string | null {
  const i = TIER_ORDER.indexOf(tier as (typeof TIER_ORDER)[number]);
  return i >= 0 && i < TIER_ORDER.length - 1 ? TIER_ORDER[i + 1] : null;
}

/**
 * Capabilities the *next* tier up has that this one doesn't — for a
 * "what you're missing, upgrade to get it" upsell section. Compared as
 * plain capabilities, not deriveFeatureBullets's quota-aware wording — an
 * upsell only needs to say the capability doesn't exist yet, not repeat a
 * specific count. `nextTierGates: null` (already the top tier, or an
 * unmapped one) always returns no missing capabilities.
 */
export function deriveMissingCapabilities(
  gates: PlanGateFlags,
  nextTierGates: PlanGateFlags | null,
): string[] {
  if (!nextTierGates) return [];
  return GATE_CAPABILITY_LABELS
    .filter(({ key }) => nextTierGates[key] && !gates[key])
    .map(({ label }) => label);
}
