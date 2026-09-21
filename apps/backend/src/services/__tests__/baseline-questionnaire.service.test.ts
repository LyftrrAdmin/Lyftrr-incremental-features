import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../db', () => ({
  getDb: vi.fn(),
}));

vi.mock('../role-resolution.service', () => ({
  resolveAndPersistProfileRoles: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../user-skills.service', () => ({
  upsertUserSkills: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../workers/baseline-anchor.queue', () => ({
  generateAnchorsThroughQueue: vi.fn().mockResolvedValue(null),
}));

import { getDb } from '../../db';
import { resolveAndPersistProfileRoles } from '../role-resolution.service';
import { generateAnchorsThroughQueue } from '../../workers/baseline-anchor.queue';
import {
  domainTrackFromTrackId,
  getNextQuestion,
} from '../baseline-questionnaire.service';

const USER_ID = 'user-1';
const LEVEL_ID = 'product_ic_eng.sde_2';
const SYNTH_LEVEL_ID = 'synth_legal.junior_legal_associate';

/**
 * getNextQuestion issues its selects in a fixed order. The first two end in
 * `.limit(1)`, the last two end at `.where(...)` and are awaited directly, so
 * the mock resolves the queued row set from `where()` and exposes `limit()`
 * as a pass-through.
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

function profileRow(
  levelId: string | null,
  leg: Record<string, unknown> = {},
) {
  return {
    levelId,
    meta: levelId
      ? { current: { trackId: 'product_ic_eng', canonicalTitle: 'X', ...leg } }
      : null,
    resumeSkillEstimates: {},
  };
}

const EXPECTED_ROW = {
  skillKey: 'python',
  importance: 'core',
  minProficiency: 2,
};

function stubFetch(payload: unknown, ok = true) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    json: async () => payload,
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('getNextQuestion — unavailable reasons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveAndPersistProfileRoles).mockResolvedValue(undefined as never);
    vi.mocked(generateAnchorsThroughQueue).mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports unresolved_role when the resolver throws', async () => {
    vi.mocked(getDb).mockReturnValue(makeDb([[profileRow(null)]]) as never);
    vi.mocked(resolveAndPersistProfileRoles).mockRejectedValue(new Error('ai down'));

    const res = await getNextQuestion(USER_ID);

    expect(res).toEqual({ status: 'unavailable', reason: 'unresolved_role' });
  });

  it('reports unresolved_role when the level is still null after re-resolving', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([[profileRow(null)], [profileRow(null)]]) as never,
    );

    const res = await getNextQuestion(USER_ID);

    expect(resolveAndPersistProfileRoles).toHaveBeenCalledWith(USER_ID);
    expect(res).toEqual({ status: 'unavailable', reason: 'unresolved_role' });
  });

  it('reports no_expected_skills when the level has no role_level_skills rows', async () => {
    vi.mocked(getDb).mockReturnValue(makeDb([[profileRow(LEVEL_ID)], []]) as never);

    const res = await getNextQuestion(USER_ID);

    expect(res).toEqual({ status: 'unavailable', reason: 'no_expected_skills' });
  });

  it('reports ai_unavailable when plan-session fails', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([[profileRow(LEVEL_ID)], [EXPECTED_ROW], []]) as never,
    );
    stubFetch(null, false);

    const res = await getNextQuestion(USER_ID);

    expect(res).toEqual({ status: 'unavailable', reason: 'ai_unavailable' });
  });

  it('reports empty_plan when the plan has no items and is not complete', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([[profileRow(LEVEL_ID)], [EXPECTED_ROW], []]) as never,
    );
    stubFetch({
      plan: {
        items: [],
        skippedCount: 0,
        totalExpected: 1,
        remainingCount: 0,
        timeboxed: false,
        questionnaireComplete: false,
      },
    });

    const res = await getNextQuestion(USER_ID);

    expect(res).toEqual({ status: 'unavailable', reason: 'empty_plan' });
  });

  it('reports complete (not empty_plan) when the plan has no items but every expected skill is already known', async () => {
    // Confirmed live: the planner can return items:[] with
    // questionnaireComplete:false even when knownSkills already covers every
    // expectedSkills entry — an AI-side inconsistency. The service must not
    // just relay that as unavailable when it can see for itself that nothing
    // is actually missing.
    vi.mocked(getDb).mockReturnValue(
      makeDb([
        [profileRow(LEVEL_ID)],
        [EXPECTED_ROW],
        [{ skillKey: 'python', proficiency: 3, source: 'baseline_questionnaire' }],
      ]) as never,
    );
    stubFetch({
      plan: {
        items: [],
        skippedCount: 0,
        totalExpected: 1,
        remainingCount: 0,
        timeboxed: false,
        questionnaireComplete: false,
      },
    });

    const res = await getNextQuestion(USER_ID);

    expect(res).toEqual({ status: 'complete' });
  });

  it('reports anchor_timeout when the BARS ladder job returns nothing', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([[profileRow(LEVEL_ID)], [EXPECTED_ROW], []]) as never,
    );
    stubFetch({
      plan: {
        items: [
          {
            skillKey: 'python',
            skillLabel: 'Python',
            domainTrack: 'product_ic_eng',
            targetProficiency: 'intermediate',
          },
        ],
        skippedCount: 0,
        totalExpected: 1,
        remainingCount: 1,
        timeboxed: false,
        questionnaireComplete: false,
      },
    });

    const res = await getNextQuestion(USER_ID);

    expect(res).toEqual({ status: 'unavailable', reason: 'anchor_timeout' });
  });

  it('returns complete without a reason when the questionnaire is finished', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([[profileRow(LEVEL_ID)], [EXPECTED_ROW], []]) as never,
    );
    stubFetch({
      plan: {
        items: [],
        skippedCount: 0,
        totalExpected: 1,
        remainingCount: 0,
        timeboxed: false,
        questionnaireComplete: true,
      },
    });

    const res = await getNextQuestion(USER_ID);

    expect(res).toEqual({ status: 'complete' });
  });

  it('produces a distinct reason for every unavailable branch', async () => {
    // Guards the contract in 03 section 7.4: the five reasons map one-to-one
    // onto the early returns, so a new branch cannot silently reuse one.
    const seen = new Set<string>();
    const scenarios: Array<() => Promise<unknown>> = [
      async () => {
        vi.mocked(getDb).mockReturnValue(makeDb([[profileRow(null)], [profileRow(null)]]) as never);
        return getNextQuestion(USER_ID);
      },
      async () => {
        vi.mocked(getDb).mockReturnValue(makeDb([[profileRow(LEVEL_ID)], []]) as never);
        return getNextQuestion(USER_ID);
      },
      async () => {
        vi.mocked(getDb).mockReturnValue(
          makeDb([[profileRow(LEVEL_ID)], [EXPECTED_ROW], []]) as never,
        );
        stubFetch(null, false);
        return getNextQuestion(USER_ID);
      },
    ];
    for (const run of scenarios) {
      const r = (await run()) as { reason?: string };
      if (r.reason) seen.add(r.reason);
    }
    expect(seen).toEqual(new Set(['unresolved_role', 'no_expected_skills', 'ai_unavailable']));
  });
});

describe('domainTrackFromTrackId', () => {
  it('passes a curated track id through unchanged', () => {
    expect(domainTrackFromTrackId('product_ic_eng')).toBe('product_ic_eng');
  });

  it('strips the synth_ prefix so one function shares one anchor cache key', () => {
    expect(domainTrackFromTrackId('synth_legal')).toBe('legal');
    expect(domainTrackFromTrackId('synth_marketing')).toBe('marketing');
  });

  it('falls back to general when there is no current leg', () => {
    expect(domainTrackFromTrackId(null)).toBe('general');
    expect(domainTrackFromTrackId(undefined)).toBe('general');
  });

  it('falls back to general rather than an empty track for a bare prefix', () => {
    expect(domainTrackFromTrackId('synth_')).toBe('general');
  });
});

describe('getNextQuestion — synthesized levels', () => {
  const LADDER = {
    skillKey: 'python',
    skillLabel: 'Python',
    domainTrack: 'legal',
    roleProficiencyTarget: 'intermediate',
    anchors: [{ level: 1, statement: 'a' }],
    sourceUrls: [],
    cached: false,
    fallbackUsed: false,
    rephrased: false,
  };

  const PLAN = {
    plan: {
      items: [
        {
          skillKey: 'python',
          skillLabel: 'Python',
          domainTrack: 'legal',
          targetProficiency: 'intermediate',
        },
      ],
      skippedCount: 0,
      totalExpected: 1,
      remainingCount: 1,
      timeboxed: false,
      questionnaireComplete: false,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveAndPersistProfileRoles).mockResolvedValue(undefined as never);
    vi.mocked(generateAnchorsThroughQueue).mockResolvedValue(LADDER as never);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks plan-session for the prefix-stripped domain track', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([
        [profileRow(SYNTH_LEVEL_ID, { trackId: 'synth_legal', method: 'llm_synthesized' })],
        [EXPECTED_ROW],
        [],
      ]) as never,
    );
    const fetchMock = stubFetch(PLAN);

    await getNextQuestion(USER_ID);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string).domainTrack).toBe('legal');
  });

  it('flags the payload as a draft when the level was synthesized', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([
        [profileRow(SYNTH_LEVEL_ID, { trackId: 'synth_legal', method: 'llm_synthesized' })],
        [EXPECTED_ROW],
        [],
      ]) as never,
    );
    stubFetch(PLAN);

    const res = await getNextQuestion(USER_ID);

    expect(res).toMatchObject({ status: 'question', roleMapDraft: true });
    // The method itself stays server-side; only the boolean crosses the wire.
    expect(Object.keys(res)).not.toContain('method');
  });

  it('does not flag a curated resolution as a draft', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([
        [profileRow(LEVEL_ID, { method: 'alias_exact' })],
        [EXPECTED_ROW],
        [],
      ]) as never,
    );
    const fetchMock = stubFetch(PLAN);

    const res = await getNextQuestion(USER_ID);

    expect(res).toMatchObject({ status: 'question', roleMapDraft: false });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string).domainTrack).toBe('product_ic_eng');
  });

  it('does not flag a leg with no recorded method as a draft', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb([[profileRow(LEVEL_ID)], [EXPECTED_ROW], []]) as never,
    );
    stubFetch(PLAN);

    expect(await getNextQuestion(USER_ID)).toMatchObject({ roleMapDraft: false });
  });
});
