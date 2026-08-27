import { describe, expect, it } from 'vitest';
import { deriveFeatureBullets } from '../plan-feature-copy';
import type { PlanGateFlags } from '../../db/schema/plans';

const ALL_FALSE: PlanGateFlags = {
  lifterBooking: false, communityAccess: false, milestoneTracking: false,
  roiSummary: false, roadmapDetail: false, trajectoryDetail: false,
  trajectoryRefinement: false, pulseInsights: false,
};

const UNLIMITED = { session_limit: null, refinement_limit: null, pulse_insights_per_week: null };

describe('deriveFeatureBullets', () => {
  it('returns no bullets when every gate is false (Discover)', () => {
    expect(deriveFeatureBullets(ALL_FALSE, UNLIMITED)).toEqual([]);
  });

  it('renders one label per true gate, in fixed order, regardless of input key order', () => {
    const gates: PlanGateFlags = {
      ...ALL_FALSE,
      communityAccess: true,
      trajectoryDetail: true,
      milestoneTracking: true,
    };
    expect(deriveFeatureBullets(gates, UNLIMITED)).toEqual([
      'Full trajectory details',
      'Milestone tracking',
      'Community access',
    ]);
  });

  it('renders "Unlimited ..." for a null quota', () => {
    const gates: PlanGateFlags = {
      ...ALL_FALSE,
      trajectoryRefinement: true,
      lifterBooking: true,
      pulseInsights: true,
    };
    expect(deriveFeatureBullets(gates, UNLIMITED)).toEqual([
      'Unlimited trajectory refinements',
      'Unlimited Lifter sessions',
      'Unlimited pulse insights',
    ]);
  });

  it('renders the real count for a finite quota, singular vs plural', () => {
    const gates: PlanGateFlags = {
      ...ALL_FALSE,
      trajectoryRefinement: true,
      lifterBooking: true,
      pulseInsights: true,
    };
    expect(
      deriveFeatureBullets(gates, { session_limit: 1, refinement_limit: 5, pulse_insights_per_week: 3 }),
    ).toEqual([
      'Refine trajectory (5/month)',
      '1 Lifter session/month',
      '3 pulse insights/week',
    ]);
  });

  it('matches the real rise-monthly row (regression guard for the session_limit=4 case)', () => {
    const gates: PlanGateFlags = {
      lifterBooking: true, communityAccess: false, milestoneTracking: true,
      roiSummary: true, roadmapDetail: true, trajectoryDetail: true,
      trajectoryRefinement: true, pulseInsights: true,
    };
    expect(
      deriveFeatureBullets(gates, { session_limit: 4, refinement_limit: 5, pulse_insights_per_week: 3 }),
    ).toEqual([
      'Full trajectory details',
      'Detailed adaptive roadmap',
      'ROI & career value tracking',
      'Milestone tracking',
      'Refine trajectory (5/month)',
      '4 Lifter sessions/month',
      '3 pulse insights/week',
    ]);
  });

  it('matches the real accelerate-monthly row (communityAccess + unlimited quotas)', () => {
    const gates: PlanGateFlags = {
      lifterBooking: true, communityAccess: true, milestoneTracking: true,
      roiSummary: true, roadmapDetail: true, trajectoryDetail: true,
      trajectoryRefinement: true, pulseInsights: true,
    };
    expect(deriveFeatureBullets(gates, UNLIMITED)).toEqual([
      'Full trajectory details',
      'Detailed adaptive roadmap',
      'ROI & career value tracking',
      'Milestone tracking',
      'Unlimited trajectory refinements',
      'Unlimited Lifter sessions',
      'Unlimited pulse insights',
      'Community access',
    ]);
  });
});
