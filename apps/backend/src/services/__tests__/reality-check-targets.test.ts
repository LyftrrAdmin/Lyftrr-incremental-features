import { describe, expect, it } from 'vitest';
import {
  isUncommittedTrajectory,
  nearerGoalSuggestion,
  withHydratedNearerGoal,
} from '../reality-check-targets';
import type { RealityCheck } from '../../contracts/trajectory';

const QA_TO_CTO: RealityCheck = {
  aspirationRealismScore: 18,
  requiresRealityCheck: true,
  edgeScenario: 'unrealistic_timeline',
  headline: 'Your goal is ambitious, here’s what the data says',
  goalSummary: 'QA (4 yrs) → CTO in 3 years',
  selectedTimelineLabel: '3 years',
  typicalTimelineLabel: '10-15 years',
  typicalTimelineCaption: 'for the transition among comparable profiles',
  achievedInTimelinePctLabel: '2-3%',
  achievedInTimelineCaption: 'grounded estimate from comparable catalog timelines',
  realisticNearestStep: 'Senior QA',
  realisticNearestStepCaption: 'achievable in 2 years from your current level',
  suggestedNearTermTargets: [],
  signals: {
    levelDistance: 6,
    movement: 'unknown',
    statedTimelineMonths: 36,
    catalogTypicalMonthsMin: 120,
    catalogTypicalMonthsMax: 180,
    domainSwitch: false,
  },
};

describe('nearerGoalSuggestion', () => {
  it('hydrates Senior QA from the displayed nearest step when suggestions are empty', () => {
    const suggestion = nearerGoalSuggestion(QA_TO_CTO);
    expect(suggestion).toEqual({
      title: 'Senior QA',
      timelineLabel: '2 years',
      catalogTrajectoryId: null,
      rationale: 'Realistic nearest step from your current level',
    });
  });

  it('keeps an existing catalog/taxonomy suggestion', () => {
    const existing = {
      title: 'Staff Engineer',
      timelineLabel: '2 years',
      catalogTrajectoryId: null,
      rationale: 'Closest grounded step within your stated timeline',
    };
    expect(
      nearerGoalSuggestion({
        ...QA_TO_CTO,
        suggestedNearTermTargets: [existing],
      }),
    ).toEqual(existing);
  });

  it('does not invent a nearer goal when the displayed step is the long-term target', () => {
    expect(
      nearerGoalSuggestion({
        ...QA_TO_CTO,
        goalSummary: 'Product Manager → Senior Product Manager in 2 years',
        realisticNearestStep: 'Senior Product Manager',
      }),
    ).toBeNull();
  });

  it('does not invent a nearer goal from a placeholder step', () => {
    expect(
      nearerGoalSuggestion({
        ...QA_TO_CTO,
        realisticNearestStep: 'your next role',
      }),
    ).toBeNull();
  });
});

describe('withHydratedNearerGoal', () => {
  it('fills suggestedNearTermTargets so Nearer Goal, Faster can generate that path', () => {
    const hydrated = withHydratedNearerGoal(QA_TO_CTO);
    expect(hydrated.suggestedNearTermTargets).toHaveLength(1);
    expect(hydrated.suggestedNearTermTargets[0]?.title).toBe('Senior QA');
  });
});

describe('isUncommittedTrajectory', () => {
  it('treats a missing row or a generating row with no selected path as unstarted', () => {
    expect(isUncommittedTrajectory(undefined)).toBe(true);
    expect(isUncommittedTrajectory({ selected_path_id: null })).toBe(true);
  });

  it('treats a selected path as a started trajectory', () => {
    expect(isUncommittedTrajectory({ selected_path_id: 'path-1' })).toBe(false);
  });
});
