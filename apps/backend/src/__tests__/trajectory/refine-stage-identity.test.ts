import { describe, expect, it } from 'vitest';
import { buildRefinementAiInput } from '../../services/trajectory-job-processor';
import type { AiStageRow } from '../../services/trajectory-snapshot';

// Regression coverage for the live-confirmed bug: renaming an existing
// stage used to be indistinguishable from "delete one stage, add a new
// one" (both the frontend and the AI request only ever carried stage
// NAMES). buildRefinementAiInput is what now resolves stage identity by
// real DB id instead, so renaming, adding, deleting, and reordering can
// each be told apart correctly before anything reaches the AI service.

const foundation: AiStageRow = {
  number: 1,
  name: 'Foundation',
  timelineLabel: '0-6 months',
  milestones: [{ sortOrder: 1, name: 'Do the thing', description: '', rationale: '', recommendedActions: [], careerValueInr: 0 }],
  skills: [{ name: 'Leadership' }],
  dbId: 'db-stage-1',
};

const growth: AiStageRow = {
  number: 2,
  name: 'Growth',
  timelineLabel: '6-12 months',
  milestones: [{ sortOrder: 1, name: 'Do another thing', description: '', rationale: '', recommendedActions: [], careerValueInr: 0 }],
  skills: [],
  dbId: 'db-stage-2',
};

describe('buildRefinementAiInput — stage identity by id, not by name', () => {
  it('renaming the only existing stage keeps it as ONE stage, sent to the AI under its old name', () => {
    // This is the exact live repro: 1 stage "Foundation", renamed in the UI
    // to "Foundation Renamed". Before the fix, this produced 2 stages.
    const { stagesForAi, stageOrderForAi, renameByDbName } = buildRefinementAiInput(
      { stages: [{ id: 'db-stage-1', name: 'Foundation Renamed' }] },
      { catalogTrajectoryId: null, detailsCache: {}, stages: [foundation] },
    );

    expect(stagesForAi).toHaveLength(1);
    expect(stagesForAi[0]!.name).toBe('Foundation'); // AI sees the stable name
    expect(stagesForAi[0]!.milestones).toHaveLength(1); // real milestones preserved, not wiped to a stub
    expect(stageOrderForAi).toEqual(['Foundation']);
    expect(renameByDbName.get('foundation')).toBe('Foundation Renamed');
  });

  it('a genuinely new stage (synthetic frontend id) is injected as an empty stub, not confused with an existing one', () => {
    const { stagesForAi, stageOrderForAi, renameByDbName } = buildRefinementAiInput(
      {
        stages: [
          { id: 'db-stage-1', name: 'Foundation' },
          { id: 'custom-1700000000000', name: 'Interview Prep' },
        ],
      },
      { catalogTrajectoryId: null, detailsCache: {}, stages: [foundation] },
    );

    expect(stagesForAi).toHaveLength(2);
    const newStub = stagesForAi.find((s) => s.name === 'Interview Prep');
    expect(newStub).toBeDefined();
    expect(newStub!.milestones).toHaveLength(0); // empty stub, ready for AI enrichment
    expect(stageOrderForAi).toEqual(['Foundation', 'Interview Prep']);
    expect(renameByDbName.size).toBe(0); // no rename involved
  });

  it('a real DB stage missing from the incoming list is a deletion — excluded, never reaches the AI', () => {
    const { stagesForAi, stageOrderForAi } = buildRefinementAiInput(
      { stages: [{ id: 'db-stage-1', name: 'Foundation' }] }, // "Growth" dropped
      { catalogTrajectoryId: null, detailsCache: {}, stages: [foundation, growth] },
    );

    expect(stagesForAi).toHaveLength(1);
    expect(stagesForAi.some((s) => s.name === 'Growth')).toBe(false);
    expect(stageOrderForAi).toEqual(['Foundation']);
  });

  it('reordering existing stages preserves identity and produces the new order', () => {
    const { stagesForAi, stageOrderForAi, renameByDbName } = buildRefinementAiInput(
      {
        stages: [
          { id: 'db-stage-2', name: 'Growth' },
          { id: 'db-stage-1', name: 'Foundation' },
        ],
      },
      { catalogTrajectoryId: null, detailsCache: {}, stages: [foundation, growth] },
    );

    expect(stageOrderForAi).toEqual(['Growth', 'Foundation']);
    expect(stagesForAi.map((s) => s.name).sort()).toEqual(['Foundation', 'Growth']);
    expect(renameByDbName.size).toBe(0);
  });

  it('no stage edits at all falls back to the unmodified current stage list (today\'s behavior for a pure timeline/effort/free-text refine)', () => {
    const { stagesForAi, stageOrderForAi } = buildRefinementAiInput(
      { timelineMonths: 30 },
      { catalogTrajectoryId: null, detailsCache: {}, stages: [foundation, growth] },
    );

    expect(stagesForAi).toEqual([foundation, growth]);
    expect(stageOrderForAi).toBeUndefined();
  });
});
