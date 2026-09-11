/**
 * The baseline questionnaire with TARGET_ROLE_READINESS_ENABLED on.
 *
 * The flag-off behaviour lives in `baseline-questionnaire.service.test.ts` and
 * `src/__tests__/baseline/baseline-questionnaire.test.ts`, which between them
 * assert that nothing about today's output moves. This file is the other half:
 * what changes once the flag is on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../db', () => ({ getDb: vi.fn() }));

/**
 * pino writes through sonic-boom, not process.stdout.write, so spying on the
 * stream captures nothing. Mock the logger factory instead and assert on the
 * objects the service actually passes.
 */
const logged: Record<string, unknown>[] = [];
vi.mock('pino', () => {
  const record = (o: Record<string, unknown>) => {
    logged.push(o);
  };
  const logger = { info: record, warn: record, error: record, debug: record };
  return { default: () => logger, pino: () => logger };
});

vi.mock('../../config', () => ({
  config: {
    AI_SERVICE_URL: 'https://ai.internal.test',
    AI_INTERNAL_API_KEY: 'test-key',
    TARGET_ROLE_READINESS_ENABLED: true,
  },
}));

vi.mock('../role-resolution.service', () => ({
  resolveAndPersistProfileRoles: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../user-skills.service', () => ({
  upsertUserSkills: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../workers/baseline-anchor.queue', () => ({
  generateAnchorsThroughQueue: vi.fn(),
}));

import { getDb } from '../../db';
import { generateAnchorsThroughQueue } from '../../workers/baseline-anchor.queue';
import { resolveAndPersistProfileRoles } from '../role-resolution.service';
import { getNextQuestion } from '../baseline-questionnaire.service';
import { classifyRelatedness } from '../relatedness';
import { composePool } from '../question-pool';

const USER_ID = 'user-1';
const CURRENT_LEVEL = 'product_ic_eng.sde_3';
const TARGET_LEVEL_SAME_TRACK = 'product_ic_eng.sde_4';
const TARGET_LEVEL_OTHER_FIELD = 'analytics_ic.analyst';
const SYNTH_TARGET_LEVEL = 'synth_legal.general_counsel';

const LADDER = {
  skillKey: 'x',
  skillLabel: 'X',
  domainTrack: 'x',
  roleProficiencyTarget: 'entry',
  anchors: [],
  sourceUrls: [],
  cached: false,
  fallbackUsed: false,
  rephrased: false,
};

/**
 * Selects are consumed in call order. With the flag on and a target level
 * present the order is: profile, role_level_skills, role_tracks, user_skills --
 * role_tracks comes third because the classifier only runs once the expectation
 * rows prove a target pool exists, which is also what keeps the flag-off path
 * from issuing the extra query at all.
 */
function makeDb(rowSets: unknown[][]) {
  let i = 0;
  const select = vi.fn().mockImplementation(() => ({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockImplementation(() => {
        const rows = rowSets[i] ?? [];
        i += 1;
        const p = Promise.resolve(rows);
        return {
          limit: () => p,
          then: (res: unknown, rej: unknown) =>
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            p.then(res as any, rej as any),
        };
      }),
    }),
  }));
  return { select };
}

function profile(over: Record<string, unknown> = {}) {
  return {
    levelId: CURRENT_LEVEL,
    questionnaireTargetLevelId: TARGET_LEVEL_SAME_TRACK,
    targetRole: 'Staff Engineer',
    movementType: 'grow_in_track',
    meta: {
      current: {
        trackId: 'product_ic_eng',
        canonicalTitle: 'Senior Software Engineer',
        method: 'alias_exact',
      },
      questionnaireTarget: {
        trackId: 'product_ic_eng',
        canonicalTitle: 'Staff Engineer',
        method: 'alias_exact',
      },
    },
    resumeSkillEstimates: {},
    ...over,
  };
}

const TRACKS = [
  { trackId: 'product_ic_eng', fn: 'engineering' },
  { trackId: 'analytics_ic', fn: 'data' },
  { trackId: 'synth_legal', fn: 'legal' },
];

/** The real sde_3 and sde_4 expectation sets, from role_level_skills.json. */
const SDE_3_ROWS = [
  { levelId: CURRENT_LEVEL, skillKey: 'system_design', importance: 'core', minProficiency: 1 },
  { levelId: CURRENT_LEVEL, skillKey: 'api_design', importance: 'core', minProficiency: 1 },
  { levelId: CURRENT_LEVEL, skillKey: 'stakeholder_mgmt', importance: 'core', minProficiency: 1 },
  { levelId: CURRENT_LEVEL, skillKey: 'mentoring', importance: 'core', minProficiency: 1 },
  { levelId: CURRENT_LEVEL, skillKey: 'strategic_thinking', importance: 'nice_to_have', minProficiency: 1 },
];
const SDE_4_ROWS = [
  { levelId: TARGET_LEVEL_SAME_TRACK, skillKey: 'system_design', importance: 'core', minProficiency: 1 },
  { levelId: TARGET_LEVEL_SAME_TRACK, skillKey: 'strategic_thinking', importance: 'core', minProficiency: 1 },
  { levelId: TARGET_LEVEL_SAME_TRACK, skillKey: 'stakeholder_mgmt', importance: 'core', minProficiency: 1 },
  { levelId: TARGET_LEVEL_SAME_TRACK, skillKey: 'decision_making', importance: 'nice_to_have', minProficiency: 1 },
];

type PlanOver = Partial<{
  items: unknown[];
  totalExpected: number;
  remainingCount: number;
  timeboxed: boolean;
  questionnaireComplete: boolean;
}>;

let lastPlanBody: Record<string, unknown> | null = null;

function stubPlan(over: PlanOver = {}) {
  lastPlanBody = null;
  const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
    lastPlanBody = JSON.parse(init.body as string);
    const items = over.items ?? [
      {
        skillKey: 'system_design',
        skillLabel: 'System Design',
        importance: 'core',
        domainTrack: 'product_ic_eng',
        targetProficiency: 'entry',
        origin: 'target',
      },
    ];
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({
        plan: {
          items,
          clarifiers: [],
          skippedCount: 0,
          totalExpected: over.totalExpected ?? 6,
          remainingCount: over.remainingCount ?? 5,
          timeboxed: over.timeboxed ?? false,
          questionnaireComplete: over.questionnaireComplete ?? false,
        },
      }),
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('getNextQuestion with target-role readiness on', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(generateAnchorsThroughQueue).mockResolvedValue(LADDER as never);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('T15 — pool composition and the degradation ladder', () => {
    it('asks about the target role, and keeps the foundations the target drops', async () => {
      // sde_3 -> sde_4 is same-track, and sde_4 drops api_design and mentoring,
      // both core one level down. The union is what stops a readiness check
      // skipping them.
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan();

      const res = await getNextQuestion(USER_ID);

      expect(res.status).toBe('question');
      const sent = lastPlanBody!['expectedSkills'] as { skillKey: string; origin: string }[];
      const byKey = new Map(sent.map((s) => [s.skillKey, s.origin]));
      expect(byKey.get('api_design')).toBe('current');
      expect(byKey.get('mentoring')).toBe('current');
      expect(byKey.get('decision_making')).toBe('target');
      expect(byKey.get('system_design')).toBe('shared');
      expect(byKey.get('stakeholder_mgmt')).toBe('shared');
    });

    it('reports the relatedness case and the pool source on the question', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan();

      const res = await getNextQuestion(USER_ID);

      expect(res).toMatchObject({
        status: 'question',
        relatedness: 'same_track',
        poolSource: 'target',
        // system_design is in BOTH sde_3 and sde_4, so it is a collision and
        // the pool tags it `shared` -- "you already do this, at a higher bar".
        origin: 'shared',
        roleTitle: 'Senior Software Engineer',
        targetRoleTitle: 'Staff Engineer',
      });
    });

    it('BLOCKING I2: a different-field move asks nothing unique to the current role', async () => {
      const analystRows = [
        { levelId: TARGET_LEVEL_OTHER_FIELD, skillKey: 'sql', importance: 'core', minProficiency: 1 },
        { levelId: TARGET_LEVEL_OTHER_FIELD, skillKey: 'data_analysis', importance: 'core', minProficiency: 1 },
      ];
      vi.mocked(getDb).mockReturnValue(
        makeDb([
          [
            profile({
              questionnaireTargetLevelId: TARGET_LEVEL_OTHER_FIELD,
              targetRole: 'Data Analyst',
              movementType: 'switch_careers',
              meta: {
                current: { trackId: 'product_ic_eng', canonicalTitle: 'Senior Software Engineer' },
                questionnaireTarget: { trackId: 'analytics_ic', canonicalTitle: 'Data Analyst' },
              },
            }),
          ],
          [...SDE_3_ROWS, ...analystRows],
          TRACKS,
          [],
        ]) as never,
      );
      stubPlan();

      const res = await getNextQuestion(USER_ID);

      expect((res as { relatedness: string }).relatedness).toBe('different_field');
      const sent = lastPlanBody!['expectedSkills'] as { skillKey: string; origin: string }[];
      expect(sent.map((s) => s.skillKey).sort()).toEqual(['data_analysis', 'sql']);
      expect(sent.every((s) => s.origin === 'target')).toBe(true);
    });

    it('tier 3: a target level with no expectation rows falls back to the current role', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], SDE_3_ROWS, TRACKS, []]) as never,
      );
      stubPlan();

      const res = await getNextQuestion(USER_ID);

      expect(res).toMatchObject({ status: 'question', poolSource: 'current_fallback' });
      const sent = lastPlanBody!['expectedSkills'] as { origin: string }[];
      expect(sent.every((s) => s.origin === 'current')).toBe(true);
    });

    it('tier 4: no target level at all is today’s questionnaire, not a failure', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([
          [
            profile({
              questionnaireTargetLevelId: null,
              targetRole: '',
              meta: {
                current: { trackId: 'product_ic_eng', canonicalTitle: 'Senior Software Engineer' },
              },
            }),
          ],
          SDE_3_ROWS,
          [],
        ]) as never,
      );
      stubPlan();

      const res = await getNextQuestion(USER_ID);

      expect(res).toMatchObject({ status: 'question', poolSource: 'current_fallback' });
      // No target role means no backfill attempt and no re-resolve.
      expect(resolveAndPersistProfileRoles).not.toHaveBeenCalled();
    });

    it('tier 5: neither leg resolved keeps the unresolved-role card', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile({ levelId: null, meta: null })], [profile({ levelId: null, meta: null })]]) as never,
      );
      stubPlan();

      expect(await getNextQuestion(USER_ID)).toEqual({
        status: 'unavailable',
        reason: 'unresolved_role',
      });
    });
  });

  describe('T16 — the session cap', () => {
    /**
     * The plan asked for a `capped` status on this endpoint, and it cannot work
     * here. `plan_session` truncates its `items` list at `max_skills`, but this
     * service reads only `items[0]` and re-plans on the next call — so
     * truncation cannot reduce how many questions get asked. With 12 unknown
     * skills and a cap of 8 the Riser is still asked all 12, one call at a time.
     * And the branch the plan described (`items` empty while `timeboxed`) is
     * unreachable: `timeboxed` requires more than 8 skills left to assess, which
     * guarantees `items` holds exactly 8. Verified directly against the planner.
     *
     * Capping a sitting needs a count of answers *within* the sitting, which is
     * state this service deliberately does not keep. So the cap moved to the
     * client, which already tracks it, and this endpoint's job is reduced to
     * reporting honestly that the pool is bigger than one sitting.
     */
    it('sends maxSkills so remainingCount and timeboxed are meaningful', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan();

      await getNextQuestion(USER_ID);

      expect(lastPlanBody!['maxSkills']).toBe(8);
    });

    it('tells the client when the pool is bigger than one sitting', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan({ timeboxed: true, remainingCount: 4, totalExpected: 12 });

      const res = await getNextQuestion(USER_ID);

      expect(res).toMatchObject({
        status: 'question',
        moreThanOneSitting: true,
        remainingCount: 4,
        totalExpected: 12,
      });
    });

    it('says nothing of the sort when the pool fits', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan({ timeboxed: false, remainingCount: 0 });

      const res = await getNextQuestion(USER_ID);

      expect(res).toMatchObject({ status: 'question', moreThanOneSitting: false });
    });

    it('I3: complete still means the pool is empty, never a truncated sitting', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan({ items: [], questionnaireComplete: true, remainingCount: 0 });

      expect(await getNextQuestion(USER_ID)).toEqual({ status: 'complete' });
    });

    it('an empty plan that is not complete is still empty_plan', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan({ items: [], timeboxed: false, remainingCount: 0 });

      expect(await getNextQuestion(USER_ID)).toEqual({
        status: 'unavailable',
        reason: 'empty_plan',
      });
    });
  });

  /**
   * T17 — the anchor domain track.
   *
   * Read this before trusting these tests: the per-question override in the
   * service is currently **the identity**, and none of the assertions below can
   * fail if it is removed. Verified by deleting it and watching all 21 tests
   * still pass.
   *
   * The reason is a property of the pool rules, not an oversight in the tests.
   * `origin` is only ever `current` inside a same-track union, and
   * `classifyRelatedness` returns `same_track` only when the two legs share a
   * `trackId` — so the current leg's track and the target leg's track are the
   * same string. A cross-function move classifies as `same_function` or
   * `different_field`, whose pools are target-only, so every question in them is
   * already worded for the target by the session-level track. The spec's
   * motivating example (a Legal Riser targeting General Counsel getting
   * engineering anchors for `governance`) is therefore unreachable.
   *
   * What these tests DO pin, and what is worth keeping: that the anchor call
   * receives the target leg's track for a cross-field move, that the `synth_`
   * prefix is stripped so one function shares one anchor cache key, and that the
   * planner's own stamped `domainTrack` is never trusted. The last test states
   * the unreachability explicitly, so that if the pool rules ever widen and it
   * starts failing, the reader is pointed straight at the override.
   */
  describe('T17 — the anchor domain track follows the question, not the session', () => {
    const SYNTH_ROWS = [
      { levelId: SYNTH_TARGET_LEVEL, skillKey: 'governance', importance: 'core', minProficiency: 2 },
      { levelId: SYNTH_TARGET_LEVEL, skillKey: 'stakeholder_mgmt', importance: 'core', minProficiency: 2 },
    ];

    function legalTargetProfile() {
      return profile({
        questionnaireTargetLevelId: SYNTH_TARGET_LEVEL,
        targetRole: 'General Counsel',
        movementType: 'switch_careers',
        meta: {
          current: { trackId: 'product_ic_eng', canonicalTitle: 'Senior Software Engineer' },
          questionnaireTarget: {
            trackId: 'synth_legal',
            canonicalTitle: 'General Counsel',
            method: 'llm_synthesized',
          },
        },
      });
    }

    function planItem(skillKey: string, origin: string) {
      return {
        items: [
          {
            skillKey,
            skillLabel: skillKey,
            importance: 'core',
            // Deliberately wrong: the planner stamps one track for the whole
            // session, and the service must override it per question.
            domainTrack: 'stamped_by_the_planner',
            targetProficiency: 'entry',
            origin,
          },
        ],
      };
    }

    it('a target-origin question is worded for the target leg', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[legalTargetProfile()], [...SDE_3_ROWS, ...SYNTH_ROWS], TRACKS, []]) as never,
      );
      stubPlan(planItem('governance', 'target'));

      const res = await getNextQuestion(USER_ID);

      // synth_legal -> legal: the prefix is stripped so every synthetic role in
      // a function shares one anchor cache key.
      expect(res).toMatchObject({ status: 'question', domainTrack: 'legal' });
      expect(generateAnchorsThroughQueue).toHaveBeenCalledWith(
        expect.objectContaining({ domainTrack: 'legal' }),
      );
    });

    it('a current-origin question is worded for the current leg', async () => {
      // Only a same-track union produces a mixed pool, so this is the sde_3 ->
      // sde_4 case and the chosen skill is one only sde_3 expects.
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan(planItem('api_design', 'current'));

      const res = await getNextQuestion(USER_ID);

      expect(res).toMatchObject({
        status: 'question',
        origin: 'current',
        domainTrack: 'product_ic_eng',
      });
      expect(generateAnchorsThroughQueue).toHaveBeenCalledWith(
        expect.objectContaining({ domainTrack: 'product_ic_eng' }),
      );
    });

    it('a shared-origin question is worded for the target leg', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[legalTargetProfile()], [...SDE_3_ROWS, ...SYNTH_ROWS], TRACKS, []]) as never,
      );
      // stakeholder_mgmt is in both sets, but this is a switch_careers /
      // different_field move, so the pool is target-only and the service tags
      // the key `target`. `shared` only arises within a same-track union.
      stubPlan(planItem('stakeholder_mgmt', 'shared'));

      const res = await getNextQuestion(USER_ID);

      expect(res).toMatchObject({ status: 'question', domainTrack: 'legal' });
    });

    it('a current-origin question can only occur where both legs share a track', () => {
      // The reason the override above is currently unreachable, asserted rather
      // than argued. composePool emits `current` only for the same_track case,
      // and classifyRelatedness only returns same_track for equal track ids
      // (or when a leg is missing, in which case there is no target pool at
      // all and the fallback path already uses the current leg's track).
      //
      // If this ever fails, a cross-track mixed pool has become reachable and
      // the per-question override in the service has stopped being a no-op --
      // which is exactly when it starts earning its keep.
      const cross = classifyRelatedness(
        { trackId: 'product_ic_eng', function: 'engineering' },
        { trackId: 'synth_legal', function: 'legal' },
        'switch_careers',
      );
      expect(cross).not.toBe('same_track');

      const sameFunctionCrossTrack = classifyRelatedness(
        { trackId: 'product_ic_eng', function: 'engineering' },
        { trackId: 'engineering_management', function: 'engineering' },
        'grow_in_track',
      );
      expect(sameFunctionCrossTrack).not.toBe('same_track');

      for (const rel of ['same_function', 'different_field'] as const) {
        const pool = composePool(
          rel,
          [{ skillKey: 'governance', importance: 'core', minProficiency: 2 }],
          [{ skillKey: 'system_design', importance: 'core', minProficiency: 1 }],
        );
        expect(pool.some((r) => r.origin === 'current')).toBe(false);
      }
    });

    it('sends the target leg as the session-level domain track', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([[legalTargetProfile()], [...SDE_3_ROWS, ...SYNTH_ROWS], TRACKS, []]) as never,
      );
      stubPlan(planItem('governance', 'target'));

      await getNextQuestion(USER_ID);

      expect(lastPlanBody!['domainTrack']).toBe('legal');
    });
  });

  describe('T19 — the pool decision is countable, and carries no PII', () => {
    it('emits exactly one planned event, with no role title or function in it', async () => {
      logged.length = 0;
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan();

      await getNextQuestion(USER_ID);

      const planned = logged.filter((l) => l['event'] === 'baseline.next.planned');
      expect(planned).toHaveLength(1);
      expect(planned[0]).toMatchObject({
        relatedness: 'same_track',
        poolSource: 'target',
        // sde_4's 4 rows, plus api_design and mentoring which sde_4 drops.
        poolSize: 6,
        origin: 'shared',
        capped: false,
      });

      // Ids and reasons only. A role title in an aggregate signal is a slow
      // leak: it ends up in log search, dashboards and screenshots.
      const serialized = JSON.stringify(planned[0]);
      for (const leak of ['Senior Software Engineer', 'Staff Engineer', 'engineering']) {
        expect(serialized).not.toContain(leak);
      }
    });

    it('emits no pool_fallback when the target pool was used', async () => {
      logged.length = 0;
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan();

      await getNextQuestion(USER_ID);

      expect(
        logged.filter((l) => l['event'] === 'baseline.next.pool_fallback'),
      ).toHaveLength(0);
    });

    it('I4: tier 3 emits one pool_fallback, reason no_expectation_rows', async () => {
      logged.length = 0;
      // The target level is set but contributes no expectation rows.
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], SDE_3_ROWS, TRACKS, []]) as never,
      );
      stubPlan({
        items: [
          {
            skillKey: 'api_design',
            skillLabel: 'API Design',
            importance: 'core',
            domainTrack: 'x',
            targetProficiency: 'entry',
            origin: 'current',
          },
        ],
      });

      await getNextQuestion(USER_ID);

      const fallbacks = logged.filter(
        (l) => l['event'] === 'baseline.next.pool_fallback',
      );
      expect(fallbacks).toHaveLength(1);
      expect(fallbacks[0]).toMatchObject({ reason: 'no_expectation_rows' });
    });

    it('I4: tier 4 emits one pool_fallback, with a DIFFERENT reason', async () => {
      logged.length = 0;
      // Tier 3 is a synthesis-quality problem; tier 4 is a gate, cap, title
      // rejection or timeout. Same fallback, different fix, so the reasons must
      // not be collapsed.
      vi.mocked(getDb).mockReturnValue(
        makeDb([
          [
            profile({
              questionnaireTargetLevelId: null,
              targetRole: '',
              meta: { current: { trackId: 'product_ic_eng', canonicalTitle: 'X' } },
            }),
          ],
          SDE_3_ROWS,
          [],
        ]) as never,
      );
      stubPlan({
        items: [
          {
            skillKey: 'api_design',
            skillLabel: 'API Design',
            importance: 'core',
            domainTrack: 'x',
            targetProficiency: 'entry',
            origin: 'current',
          },
        ],
      });

      await getNextQuestion(USER_ID);

      const fallbacks = logged.filter(
        (l) => l['event'] === 'baseline.next.pool_fallback',
      );
      expect(fallbacks).toHaveLength(1);
      expect(fallbacks[0]).toMatchObject({ reason: 'no_target_level' });
    });

    it('records on the planned event that the pool exceeded one sitting', async () => {
      logged.length = 0;
      vi.mocked(getDb).mockReturnValue(
        makeDb([[profile()], [...SDE_3_ROWS, ...SDE_4_ROWS], TRACKS, []]) as never,
      );
      stubPlan({ timeboxed: true, remainingCount: 4, totalExpected: 12 });

      await getNextQuestion(USER_ID);

      const planned = logged.filter((l) => l['event'] === 'baseline.next.planned');
      expect(planned).toHaveLength(1);
      // `capped` on the event means "this pool needs more than one sitting",
      // which is what the planner's `timeboxed` actually reports. Whether a
      // given Riser was paused is a client-side fact and is not logged here.
      expect(planned[0]).toMatchObject({ capped: true });
    });
  });

  describe('T13 — the lazy backfill', () => {
    it('re-resolves once for a profile with a target role but no questionnaire target', async () => {
      vi.mocked(getDb).mockReturnValue(
        makeDb([
          [
            profile({
              questionnaireTargetLevelId: null,
              meta: { current: { trackId: 'product_ic_eng', canonicalTitle: 'X' } },
            }),
          ],
          // the re-read after the resolve
          [profile()],
          [...SDE_3_ROWS, ...SDE_4_ROWS],
          TRACKS,
          [],
        ]) as never,
      );
      stubPlan();

      const res = await getNextQuestion(USER_ID);

      expect(resolveAndPersistProfileRoles).toHaveBeenCalledTimes(1);
      expect(res).toMatchObject({ status: 'question', poolSource: 'target' });
    });

    it('serves the current-role pool rather than an error when the backfill throws', async () => {
      vi.mocked(resolveAndPersistProfileRoles).mockRejectedValueOnce(
        new Error('AI down'),
      );
      const noTarget = profile({
        questionnaireTargetLevelId: null,
        meta: { current: { trackId: 'product_ic_eng', canonicalTitle: 'X' } },
      });
      vi.mocked(getDb).mockReturnValue(
        // profile, the re-read after the failed resolve, expectations, known.
        makeDb([[noTarget], [noTarget], SDE_3_ROWS, []]) as never,
      );
      stubPlan({
        items: [
          {
            skillKey: 'api_design',
            skillLabel: 'API Design',
            importance: 'core',
            domainTrack: 'x',
            targetProficiency: 'entry',
            origin: 'current',
          },
        ],
      });

      const res = await getNextQuestion(USER_ID);

      // A Riser who already has a current level must not lose their
      // questionnaire because the target could not be resolved.
      expect(res).toMatchObject({ status: 'question', poolSource: 'current_fallback' });
    });
  });
});

describe('the reported relatedness on a fallback reflects the declaration', () => {
  // `relatedness` on baseline.next.planned drives the case-mix alert, so a
  // fallback that always reported `same_track` would bias it toward growth.
  it('reports different_field for a career switcher with no goal level', async () => {
    logged.length = 0;
    vi.mocked(getDb).mockReturnValue(
      makeDb([
        [
          profile({
            questionnaireTargetLevelId: null,
            targetRole: '',
            movementType: 'switch_careers',
            meta: { current: { trackId: 'product_ic_eng', canonicalTitle: 'X' } },
          }),
        ],
        SDE_3_ROWS,
        [],
      ]) as never,
    );
    stubPlan({
      items: [
        {
          skillKey: 'api_design',
          skillLabel: 'API Design',
          importance: 'core',
          domainTrack: 'x',
          targetProficiency: 'entry',
          origin: 'current',
        },
      ],
    });

    const res = await getNextQuestion(USER_ID);

    expect(res).toMatchObject({
      status: 'question',
      poolSource: 'current_fallback',
      relatedness: 'different_field',
    });
    const planned = logged.filter((l) => l['event'] === 'baseline.next.planned');
    expect(planned[0]).toMatchObject({ relatedness: 'different_field' });
  });

  it('reports same_track for a Riser growing in place with no goal level', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([
        [
          profile({
            questionnaireTargetLevelId: null,
            targetRole: '',
            movementType: 'grow_in_track',
            meta: { current: { trackId: 'product_ic_eng', canonicalTitle: 'X' } },
          }),
        ],
        SDE_3_ROWS,
        [],
      ]) as never,
    );
    stubPlan({
      items: [
        {
          skillKey: 'api_design',
          skillLabel: 'API Design',
          importance: 'core',
          domainTrack: 'x',
          targetProficiency: 'entry',
          origin: 'current',
        },
      ],
    });

    expect(await getNextQuestion(USER_ID)).toMatchObject({
      relatedness: 'same_track',
    });
  });
});
