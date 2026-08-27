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
