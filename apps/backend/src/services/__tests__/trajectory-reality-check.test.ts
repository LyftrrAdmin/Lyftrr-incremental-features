import { describe, it, expect, vi, beforeEach } from 'vitest';
import { normalizeRealityCheck } from '../trajectory-job-processor';
import {
  upsertRealityCheck,
  resolveRealityCheck,
  RealityCheckNotFoundError,
  RealityCheckNoSuggestionError,
  GenerationInProgressError,
} from '../trajectory.service';
import { formatGenerationId } from '../../lib/trajectory-ids';
import type { RealityCheck } from '../../contracts/trajectory';

const VALID_REALITY_CHECK = {
  aspirationRealismScore: 18,
  requiresRealityCheck: true,
  edgeScenario: 'unrealistic_timeline',
  headline: 'Your goal is ambitious, here’s what the data says',
  goalSummary: 'Junior Developer (1 yr) → CEO in 2 years',
  selectedTimelineLabel: '2 years',
  typicalTimelineLabel: '10-15 years',
  typicalTimelineCaption: 'for the transition among comparable profiles',
  achievedInTimelinePctLabel: '2-3%',
  achievedInTimelineCaption: 'grounded estimate from comparable catalog timelines',
  realisticNearestStep: 'Senior Software Engineer',
  realisticNearestStepCaption: 'achievable in 2-3 years from your current level',
  suggestedNearTermTargets: [
    {
      title: 'Senior Software Engineer',
      timelineLabel: '2-3 years',
      catalogTrajectoryId: null,
      rationale: 'Closest grounded step within your stated timeline',
    },
  ],
  signals: {
    levelDistance: 6,
    movement: 'unknown',
    statedTimelineMonths: 24,
    catalogTypicalMonthsMin: 120,
    catalogTypicalMonthsMax: 180,
    domainSwitch: false,
  },
};

describe('normalizeRealityCheck', () => {
  it('parses a valid realityCheck object from the AI response', () => {
    const result = normalizeRealityCheck({ paths: [], realityCheck: VALID_REALITY_CHECK });
    expect(result).not.toBeNull();
    expect(result?.headline).toBe(VALID_REALITY_CHECK.headline);
    expect(result?.requiresRealityCheck).toBe(true);
    expect(result?.suggestedNearTermTargets).toHaveLength(1);
  });

  it('hydrates Nearer Goal from realisticNearestStep when the AI left suggestions empty', () => {
    const result = normalizeRealityCheck({
      paths: [],
      realityCheck: {
        ...VALID_REALITY_CHECK,
        goalSummary: 'QA (4 yrs) → CTO in 3 years',
        realisticNearestStep: 'Senior QA',
        realisticNearestStepCaption: 'achievable in 2 years from your current level',
        suggestedNearTermTargets: [],
      },
    });
    expect(result?.suggestedNearTermTargets[0]?.title).toBe('Senior QA');
  });

  it('returns null when realityCheck is absent (a response with only paths, e.g. before AI PR #120 merges)', () => {
    expect(normalizeRealityCheck({ paths: [] })).toBeNull();
  });

  it('returns null when realityCheck is malformed rather than throwing', () => {
    expect(
      normalizeRealityCheck({
        paths: [],
        realityCheck: { ...VALID_REALITY_CHECK, aspirationRealismScore: 'not-a-number' },
      }),
    ).toBeNull();
  });

  it('returns null for a raw response that is not an object', () => {
    expect(normalizeRealityCheck(null)).toBeNull();
    expect(normalizeRealityCheck('unexpected string')).toBeNull();
  });
});

function makeUpsertDb() {
  const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
  const insert = vi.fn().mockReturnValue({ values });
  return { insert, _values: values, _onConflictDoUpdate: onConflictDoUpdate };
}

vi.mock('../../db', () => ({
  getDb: vi.fn(),
}));

vi.mock('../user-profile.service', () => ({
  patchUserProfile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../workers/trajectory.queue', () => ({
  enqueueTrajectoryJob: vi.fn().mockResolvedValue(undefined),
  cancelPendingTrajectoryJobsForUser: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../trajectory-redis', () => ({
  publishTrajectoryGen: vi.fn().mockResolvedValue(undefined),
  publishTrajectoryUpd: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../user-skills.service', () => ({
  loadUserSkillProficiency: vi.fn().mockResolvedValue([]),
}));

describe('upsertRealityCheck', () => {
  it('upserts on generation_id conflict, keyed by generationId', async () => {
    const db = makeUpsertDb();
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);

    await upsertRealityCheck('user-1', 'gen-uuid-1', VALID_REALITY_CHECK as unknown as RealityCheck);

    expect(db._values).toHaveBeenCalledWith({
      user_id: 'user-1',
      generation_id: 'gen-uuid-1',
      payload: VALID_REALITY_CHECK,
    });
    expect(db._onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ set: { payload: VALID_REALITY_CHECK } }),
    );
  });

  it('re-running for the same generation_id overwrites the payload (idempotent re-run)', async () => {
    const db = makeUpsertDb();
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);

    const secondRun = { ...VALID_REALITY_CHECK, aspirationRealismScore: 55 };
    await upsertRealityCheck('user-1', 'gen-uuid-1', secondRun as unknown as RealityCheck);

    expect(db._onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ set: { payload: secondRun } }),
    );
  });
});

/** Builds a mock db supporting exactly the query shapes resolveRealityCheck's
 * three branches need. `select()` calls happen in a fixed, known order —
 * relying on call order (rather than trying to sniff a table name off the
 * drizzle table object) matches how the existing `makeUpsertDb`/`makeUpdateDb`
 * helpers above already mock this db:
 *   1. resolveRealityCheck's own lookup of the reality-check row (always)
 *   2. (nearer_goal only) regeneratePathsForRealityCheckResolution's existing-
 *      trajectory check
 *   3. (nearer_goal only) regeneratePathsForRealityCheckResolution's active-job
 *      check (trajectoryGenerationJobs) — empty means no job is in flight
 *   4. (nearer_goal only) loadProfileSnapshot's profile lookup — returning `[]`
 *      short-circuits loadProfileSnapshot's early-return path before it would
 *      need a further (users) select. */
function makeResolveDb(options: {
  realityCheckRow: { id: string; payload: unknown } | undefined;
  careerTrajectory?: { id: string; status: string; generation_id: string | null };
  activeJob?: { id: string };
  /** `nearer_goal` reads the profile (none here) before it looks for a running job. */
  readsProfile?: boolean;
}) {
  const { realityCheckRow, careerTrajectory, activeJob, readsProfile } = options;

  const selectResults: unknown[][] = [
    realityCheckRow ? [realityCheckRow] : [],
    ...(readsProfile ? [[]] : []),
    careerTrajectory ? [careerTrajectory] : [],
    activeJob ? [activeJob] : [],
    [],
  ];
  let selectCallIndex = 0;
  const select = vi.fn().mockImplementation(() => ({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockImplementation(() => {
          const result = selectResults[selectCallIndex] ?? [];
          selectCallIndex += 1;
          return Promise.resolve(result);
        }),
      }),
    }),
  }));

  const updateSet = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
  const update = vi.fn().mockReturnValue({ set: updateSet });

  const insertReturning = vi.fn().mockResolvedValue([{ id: 'traj-1' }]);
  const insertValues = vi.fn().mockReturnValue({ returning: insertReturning });
  const insert = vi.fn().mockReturnValue({ values: insertValues });

  const deleteWhere = vi.fn().mockResolvedValue(undefined);
  const del = vi.fn().mockReturnValue({ where: deleteWhere });

  return { select, update, insert, delete: del, _updateSet: updateSet };
}

describe('resolveRealityCheck', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws RealityCheckNotFoundError for a malformed generationId', async () => {
    const db = makeResolveDb({ realityCheckRow: undefined });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);

    await expect(
      resolveRealityCheck('user-1', 'not-a-valid-id', 'keep_original'),
    ).rejects.toThrow(RealityCheckNotFoundError);
    expect(db.select).not.toHaveBeenCalled();
  });

  it('throws RealityCheckNotFoundError when no row matches (e.g. wrong user or generation)', async () => {
    const db = makeResolveDb({ realityCheckRow: undefined });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);

    const rawUuid = '11111111-2222-3333-4444-555555555555';
    await expect(
      resolveRealityCheck('user-1', formatGenerationId(rawUuid), 'keep_original'),
    ).rejects.toThrow(RealityCheckNotFoundError);
  });

  it('keep_original: records the choice, no profile change, not regenerating', async () => {
    const rawUuid = '11111111-2222-3333-4444-555555555555';
    const db = makeResolveDb({
      realityCheckRow: { id: 'row-1', payload: VALID_REALITY_CHECK },
    });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);
    const { patchUserProfile } = await import('../user-profile.service');

    const result = await resolveRealityCheck(
      'user-1',
      formatGenerationId(rawUuid),
      'keep_original',
    );

    expect(result).toEqual({ regenerating: false });
    expect(patchUserProfile).not.toHaveBeenCalled();
    expect(db._updateSet).toHaveBeenCalledWith(
      expect.objectContaining({ resolution: 'keep_original' }),
    );
  });

  it('recommended_path: softens target_timeline and regenerates the paths', async () => {
    const rawUuid = '11111111-2222-3333-4444-555555555555';
    const db = makeResolveDb({
      realityCheckRow: { id: 'row-1', payload: VALID_REALITY_CHECK },
    });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);
    const { patchUserProfile } = await import('../user-profile.service');

    const result = await resolveRealityCheck(
      'user-1',
      formatGenerationId(rawUuid),
      'recommended_path',
    );

    expect(result).toEqual({ regenerating: true, generationId: expect.any(String) });
    expect(patchUserProfile).toHaveBeenCalledWith('user-1', {
      targetTimeline: VALID_REALITY_CHECK.typicalTimelineLabel,
    });
    expect(db._updateSet).toHaveBeenCalledWith(
      expect.objectContaining({ resolution: 'recommended_path' }),
    );
  });

  it('nearer_goal: adopts the nearest suggestion and triggers a fresh regeneration', async () => {
    const rawUuid = '11111111-2222-3333-4444-555555555555';
    const db = makeResolveDb({
      readsProfile: true,
      realityCheckRow: { id: 'row-1', payload: VALID_REALITY_CHECK },
      careerTrajectory: { id: 'traj-1', status: 'ready', generation_id: rawUuid },
    });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);
    const { patchUserProfile } = await import('../user-profile.service');

    const result = await resolveRealityCheck(
      'user-1',
      formatGenerationId(rawUuid),
      'nearer_goal',
    );

    const suggestion = VALID_REALITY_CHECK.suggestedNearTermTargets[0];
    expect(patchUserProfile).toHaveBeenCalledWith('user-1', {
      targetRole: suggestion.title,
      targetTimeline: suggestion.timelineLabel,
    });
    expect(db._updateSet).toHaveBeenCalledWith(
      expect.objectContaining({ resolution: 'nearer_goal' }),
    );
    expect(result.regenerating).toBe(true);
    if (result.regenerating) {
      expect(typeof result.generationId).toBe('string');
      expect(result.generationId).not.toBe(formatGenerationId(rawUuid));
    }
  });

  it('nearer_goal: throws GenerationInProgressError when a job is already queued/processing', async () => {
    // Regression guard: career_trajectories.status stays 'generating' for the
    // entire time a user is looking at plain path options (that column only
    // flips to 'ready' after generate_milestones/refine) — so the real "is a
    // job actually in flight" signal has to come from trajectoryGenerationJobs,
    // not from status, or this would throw on every single nearer_goal
    // resolution regardless of whether anything is actually running.
    const rawUuid = '11111111-2222-3333-4444-555555555555';
    const db = makeResolveDb({
      readsProfile: true,
      realityCheckRow: { id: 'row-1', payload: VALID_REALITY_CHECK },
      careerTrajectory: { id: 'traj-1', status: 'generating', generation_id: rawUuid },
      activeJob: { id: 'job-1' },
    });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);
    const { patchUserProfile } = await import('../user-profile.service');

    await expect(
      resolveRealityCheck('user-1', formatGenerationId(rawUuid), 'nearer_goal'),
    ).rejects.toThrow(GenerationInProgressError);
    // The profile update already happened before the regeneration guard runs —
    // only the regeneration itself is blocked, not the choice being recorded.
    expect(patchUserProfile).toHaveBeenCalled();
  });

  it('nearer_goal: adopts realisticNearestStep when suggestedNearTermTargets is empty', async () => {
    const rawUuid = '11111111-2222-3333-4444-555555555555';
    const payloadWithoutSuggestions = {
      ...VALID_REALITY_CHECK,
      goalSummary: 'QA (4 yrs) → CTO in 3 years',
      realisticNearestStep: 'Senior QA',
      realisticNearestStepCaption: 'achievable in 2 years from your current level',
      suggestedNearTermTargets: [],
    };
    const db = makeResolveDb({
      readsProfile: true,
      realityCheckRow: { id: 'row-1', payload: payloadWithoutSuggestions },
      careerTrajectory: { id: 'traj-1', status: 'generating', generation_id: rawUuid },
    });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);
    const { patchUserProfile } = await import('../user-profile.service');

    const result = await resolveRealityCheck(
      'user-1',
      formatGenerationId(rawUuid),
      'nearer_goal',
    );

    expect(patchUserProfile).toHaveBeenCalledWith('user-1', {
      targetRole: 'Senior QA',
      targetTimeline: '2 years',
    });
    expect(result.regenerating).toBe(true);
  });

  it('nearer_goal: throws RealityCheckNoSuggestionError when there is no usable nearer step', async () => {
    const rawUuid = '11111111-2222-3333-4444-555555555555';
    const payloadWithoutSuggestions = {
      ...VALID_REALITY_CHECK,
      realisticNearestStep: 'your next role',
      suggestedNearTermTargets: [],
    };
    const db = makeResolveDb({
      readsProfile: true,
      realityCheckRow: { id: 'row-1', payload: payloadWithoutSuggestions },
    });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);
    const { patchUserProfile } = await import('../user-profile.service');

    await expect(
      resolveRealityCheck('user-1', formatGenerationId(rawUuid), 'nearer_goal'),
    ).rejects.toThrow(RealityCheckNoSuggestionError);
    expect(patchUserProfile).not.toHaveBeenCalled();
  });
});
