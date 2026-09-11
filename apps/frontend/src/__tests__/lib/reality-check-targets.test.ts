import { describe, expect, it } from 'vitest';
import { nearerGoalSuggestion } from '@/lib/reality-check-targets';
import type { RealityCheck } from '@/lib/trajectory-paths';

const QA_TO_CTO: RealityCheck = {
  aspirationRealismScore: 18,
  requiresRealityCheck: true,
  headline: 'CTO in 3 years is a big leap',
  goalSummary: 'QA (4 yrs) → CTO in 3 years',
  selectedTimelineLabel: '3 years',
  typicalTimelineLabel: '10-15 years',
  typicalTimelineCaption: 'for the transition among comparable profiles',
  achievedInTimelinePctLabel: '2-3%',
  achievedInTimelineCaption: 'grounded estimate from comparable catalog timelines',
  realisticNearestStep: 'Senior QA',
  realisticNearestStepCaption: 'achievable in 2 years from your current level',
  suggestedNearTermTargets: [],
};

describe('nearerGoalSuggestion', () => {
  it('enables Nearer Goal, Faster from the displayed Senior QA step', () => {
    expect(nearerGoalSuggestion(QA_TO_CTO)?.title).toBe('Senior QA');
  });

  it('stays disabled when the nearest step is a placeholder', () => {
    expect(
      nearerGoalSuggestion({
        ...QA_TO_CTO,
        realisticNearestStep: 'your next role',
      }),
    ).toBeNull();
  });
});
