import { describe, expect, it } from 'vitest';
import { stageAlreadyResolved } from '../../services/trajectory-job-processor';
import type { AiStageRow } from '../../services/trajectory-snapshot';

function stageRow(
  milestones: Array<{ _prevStatus?: string; _prevCompletionPercent?: number }>,
): AiStageRow {
  return {
    number: 1,
    name: 'Stage',
    timelineLabel: '1-3 months',
    skills: [],
    milestones: milestones.map((m, i) => ({
      sortOrder: i + 1,
      name: `Milestone ${i + 1}`,
      description: '',
      rationale: '',
      recommendedActions: [],
      careerValueInr: 0,
      ...m,
    })),
  };
}

describe('stageAlreadyResolved', () => {
  it('treats a stage with no milestones as resolved', () => {
    expect(stageAlreadyResolved(stageRow([]))).toBe(true);
  });

  it('is NOT resolved when milestones have no prior state (fresh generation)', () => {
    // This is the exact D117 case: brand-new AI-generated milestones with
    // nothing carried over yet — must not be treated as already reached.
    expect(stageAlreadyResolved(stageRow([{}, {}]))).toBe(false);
  });

  it('is resolved when every milestone carries a terminal prior status', () => {
    expect(
      stageAlreadyResolved(
        stageRow([{ _prevStatus: 'done' }, { _prevStatus: 'already_known' }]),
      ),
    ).toBe(true);
  });

  it('is resolved when every milestone carries prior completion of 100', () => {
    expect(
      stageAlreadyResolved(
        stageRow([{ _prevCompletionPercent: 100 }, { _prevCompletionPercent: 100 }]),
      ),
    ).toBe(true);
  });

  it('is NOT resolved when only some milestones are prior-complete', () => {
    expect(
      stageAlreadyResolved(
        stageRow([{ _prevStatus: 'done' }, { _prevStatus: 'not_started' }]),
      ),
    ).toBe(false);
  });
});
