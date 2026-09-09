import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

process.env.AI_SERVICE_URL ??= 'http://ai-test.local';
process.env.AI_INTERNAL_API_KEY ??= 'test-key';

// Minimal chainable query-builder mock — `.from().where().limit()` all return
// the same chain object regardless of order/count, and awaiting it resolves to
// `rows`. Mirrors __tests__/role-resolution/lifter-match.test.ts.
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

/** Each successive `select()` call consumes the next entry of `selects`, in call order. */
function makeDb(selects: unknown[][]) {
  let i = 0;
  const select = vi.fn(() => selectChain(selects[i++] ?? []));
  return { select };
}

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));
vi.mock('../../db', () => ({ getDb: mockGetDb }));

const { mockLoadProficiency, mockUpsert } = vi.hoisted(() => ({
  mockLoadProficiency: vi.fn(),
  mockUpsert: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/user-skills.service', () => ({
  loadUserSkillProficiency: mockLoadProficiency,
  upsertUserSkills: mockUpsert,
}));

const { mockGenerateAnchors } = vi.hoisted(() => ({
  mockGenerateAnchors: vi.fn(),
}));
vi.mock('../../workers/baseline-anchor.queue', () => ({
  generateAnchorsThroughQueue: mockGenerateAnchors,
}));

vi.mock('../../services/role-resolution.service', () => ({
  resolveAndPersistProfileRoles: vi.fn().mockResolvedValue(undefined),
}));

// Imported after the mocks above so the service picks up the mocked
// getDb/user-skills-service/queue, not the real implementations.
import {
  getNextQuestion,
  submitAnswer,
} from '../../services/baseline-questionnaire.service';

const originalFetch = global.fetch;

const LADDER = {
  skillKey: 'python',
  skillLabel: 'Python',
  domainTrack: 'product_ic_eng',
  roleProficiencyTarget: 'intermediate',
  anchors: [{ level: 1, statement: 'Writes basic syntax' }],
  sourceUrls: [],
  cached: true,
  fallbackUsed: false,
  rephrased: false,
};

function profileRow(
  currentMetaOverrides: Record<string, unknown> = {},
  resumeSkillEstimates: Record<string, number> | null = null,
) {
  return [
    {
      levelId: 'product_ic_eng.sde_2',
      meta: { current: { trackId: 'product_ic_eng', ...currentMetaOverrides } },
      resumeSkillEstimates,
    },
  ];
}

function expectedSkillRows() {
  return [{ skillKey: 'python', importance: 'core', minProficiency: 2 }];
}

function planResponse(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    json: async () => ({
      plan: {
        items: [
          {
            skillKey: 'python',
            skillLabel: 'Python',
            domainTrack: 'product_ic_eng',
            targetProficiency: 'intermediate',
          },
        ],
        questionnaireComplete: false,
        skippedCount: 0,
        totalExpected: 1,
        remainingCount: 1,
        timeboxed: false,
        ...overrides,
      },
    }),
  };
}

describe('baseline-questionnaire.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe('getNextQuestion', () => {
    it('returns unavailable when the user has no resolved current level', async () => {
      mockGetDb.mockReturnValue(makeDb([[]]));

      const result = await getNextQuestion('user-1');

      expect(result).toEqual({ status: 'unavailable', reason: 'unresolved_role' });
    });

    it('returns unavailable when role_level_skills has no rows for the level', async () => {
      mockGetDb.mockReturnValue(makeDb([profileRow(), []]));

      const result = await getNextQuestion('user-1');

      expect(result).toEqual({ status: 'unavailable', reason: 'no_expected_skills' });
    });

    it('returns unavailable when the plan-session call fails', async () => {
      mockGetDb.mockReturnValue(makeDb([profileRow(), expectedSkillRows()]));
      mockLoadProficiency.mockResolvedValue({});
      global.fetch = vi
        .fn()
        .mockResolvedValue({ ok: false, status: 500 }) as unknown as typeof fetch;

      const result = await getNextQuestion('user-1');

      expect(result).toEqual({ status: 'unavailable', reason: 'ai_unavailable' });
    });

    it('returns unavailable when the planner returns no items without completing', async () => {
      mockGetDb.mockReturnValue(makeDb([profileRow(), expectedSkillRows()]));
      mockLoadProficiency.mockResolvedValue({});
      global.fetch = vi
        .fn()
        .mockResolvedValue(
          planResponse({ items: [], questionnaireComplete: false }),
        ) as unknown as typeof fetch;

      const result = await getNextQuestion('user-1');

      expect(result).toEqual({ status: 'unavailable', reason: 'empty_plan' });
    });

    it('returns complete when plan-session reports questionnaireComplete', async () => {
      mockGetDb.mockReturnValue(makeDb([profileRow(), expectedSkillRows()]));
      mockLoadProficiency.mockResolvedValue({ python: 2 });
      global.fetch = vi
        .fn()
        .mockResolvedValue(
          planResponse({ items: [], questionnaireComplete: true }),
        ) as unknown as typeof fetch;

      const result = await getNextQuestion('user-1');

      expect(result).toEqual({ status: 'complete' });
    });

    it('returns the next question with its anchor ladder on a normal turn', async () => {
      mockGetDb.mockReturnValue(makeDb([profileRow(), expectedSkillRows()]));
      mockLoadProficiency.mockResolvedValue({});
      global.fetch = vi
        .fn()
        .mockResolvedValue(planResponse()) as unknown as typeof fetch;
      mockGenerateAnchors.mockResolvedValue(LADDER);

      const result = await getNextQuestion('user-1');

      expect(result).toEqual({
        status: 'question',
        skillKey: 'python',
        skillLabel: 'Python',
        domainTrack: 'product_ic_eng',
        roleTitle: null,
        // Curated resolution: nothing to caveat.
        roleMapDraft: false,
        suggestedLevel: null,
        ladder: LADDER,
        totalExpected: 1,
        remainingCount: 1,
        resolvedCount: 0,
      });
      expect(mockGenerateAnchors).toHaveBeenCalledWith({
        skillKey: 'python',
        domainTrack: 'product_ic_eng',
        roleProficiencyTarget: 'intermediate',
      });
    });

    it('includes suggestedLevel from a pending resume skill estimate when present', async () => {
      mockGetDb.mockReturnValue(
        makeDb([profileRow({}, { python: 3 }), expectedSkillRows()]),
      );
      mockLoadProficiency.mockResolvedValue({});
      global.fetch = vi
        .fn()
        .mockResolvedValue(planResponse()) as unknown as typeof fetch;
      mockGenerateAnchors.mockResolvedValue(LADDER);

      const result = await getNextQuestion('user-1');

      expect(result).toMatchObject({ status: 'question', suggestedLevel: 3 });
    });

    it('leaves suggestedLevel null when the resume estimate is for a different skill', async () => {
      mockGetDb.mockReturnValue(
        makeDb([profileRow({}, { sql: 2 }), expectedSkillRows()]),
      );
      mockLoadProficiency.mockResolvedValue({});
      global.fetch = vi
        .fn()
        .mockResolvedValue(planResponse()) as unknown as typeof fetch;
      mockGenerateAnchors.mockResolvedValue(LADDER);

      const result = await getNextQuestion('user-1');

      expect(result).toMatchObject({ status: 'question', suggestedLevel: null });
    });

    it('includes roleTitle from the profile\'s resolved canonical title when present', async () => {
      mockGetDb.mockReturnValue(
        makeDb([profileRow({ canonicalTitle: 'Senior Product Manager' }), expectedSkillRows()]),
      );
      mockLoadProficiency.mockResolvedValue({});
      global.fetch = vi
        .fn()
        .mockResolvedValue(planResponse()) as unknown as typeof fetch;
      mockGenerateAnchors.mockResolvedValue(LADDER);

      const result = await getNextQuestion('user-1');

      expect(result).toMatchObject({ status: 'question', roleTitle: 'Senior Product Manager' });
    });

    it('returns unavailable when anchor ladder generation fails', async () => {
      mockGetDb.mockReturnValue(makeDb([profileRow(), expectedSkillRows()]));
      mockLoadProficiency.mockResolvedValue({});
      global.fetch = vi
        .fn()
        .mockResolvedValue(planResponse()) as unknown as typeof fetch;
      mockGenerateAnchors.mockResolvedValue(null);

      const result = await getNextQuestion('user-1');

      expect(result).toEqual({ status: 'unavailable', reason: 'anchor_timeout' });
    });
  });

  describe('submitAnswer', () => {
    it('upserts the scored proficiency and returns ok', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          skillKey: 'python',
          proficiency: 2,
          source: 'baseline_questionnaire',
          notRelevant: false,
          upsert: {
            skillKey: 'python',
            proficiency: 2,
            source: 'baseline_questionnaire',
          },
        }),
      }) as unknown as typeof fetch;

      const result = await submitAnswer('user-1', 'python', 2);

      expect(result).toEqual({ status: 'ok' });
      expect(mockUpsert).toHaveBeenCalledWith('user-1', [
        { skillKey: 'python', proficiency: 2, source: 'baseline_questionnaire' },
      ]);
    });

    it('persists the chosen level when the AI score call fails', async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValue({ ok: false, status: 500 }) as unknown as typeof fetch;

      const result = await submitAnswer('user-1', 'python', 2);

      expect(result).toEqual({ status: 'ok' });
      expect(mockUpsert).toHaveBeenCalledWith('user-1', [
        { skillKey: 'python', proficiency: 2, source: 'baseline_questionnaire' },
      ]);
    });
  });
});
