import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../db', () => ({
  getDb: vi.fn(),
}));

import { getDb } from '../../db';
import {
  callAiResolveProfileRoles,
  resolveAndPersistProfileRoles,
  type RoleResolutionInput,
} from '../role-resolution.service';

const USER_ID = '00000000-0000-0000-0000-000000000001';

const INPUT: RoleResolutionInput = {
  currentRole: 'Junior Legal Associate',
  targetRole: '',
  skillKeys: ['contract_review'],
  skillProficiency: {},
  yearsExperience: 2,
  resolveTarget: false,
  industry: 'legal',
  professionalFunction: 'legal',
};

/** A synthesized current leg, exactly as the AI service returns one. */
const SYNTHESIZED_LEG = {
  level_id: 'synth_legal.junior_legal_associate',
  track_id: 'synth_legal',
  ordinal: 1,
  canonical_title: 'Junior Legal Associate',
  confidence: 'low' as const,
  method: 'llm_synthesized',
  score: 0.0,
};

const PROFILE_ROW = {
  user_id: USER_ID,
  current_role: 'Junior Legal Associate',
  target_role: '',
  skills: ['contract_review'],
  expertise_areas: [],
  years_experience: '3-5',
  industry: 'legal',
  professional_function: 'legal',
  role_resolution_meta: null,
  resolved_current_level_id: null,
  resolved_target_level_id: null,
};

/**
 * resolveAndPersistProfileRoles issues its reads in a fixed order — the profile
 * (ending in `.limit(1)`) then user_skills (awaited at `.where(...)`) — and its
 * writes as `update().set().where()` and `insert().values()`, both awaited.
 */
function makeDb(rowSets: unknown[][]) {
  let i = 0;
  const updateSet = vi.fn();
  const insertValues = vi.fn();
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
  const update = vi.fn().mockReturnValue({
    set: updateSet.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
  });
  const insert = vi.fn().mockReturnValue({
    values: insertValues.mockResolvedValue(undefined),
  });
  return { db: { select, update, insert }, updateSet, insertValues };
}

/** Routes by URL so the resolve call and the fire-and-forget propose call are distinguishable. */
function stubFetch(byPath: Record<string, unknown>) {
  const fetchMock = vi.fn().mockImplementation((url: string) => {
    const key = Object.keys(byPath).find((p) => url.includes(p));
    return Promise.resolve({
      ok: key !== undefined,
      status: key !== undefined ? 200 : 404,
      json: async () => (key !== undefined ? byPath[key] : null),
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Lets the `void enqueueTaxonomyProposal(...)` chain settle. */
async function flushMicrotasks() {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

describe('callAiResolveProfileRoles — synthesis opt-in', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opts into synthesis and passes the caller user id', async () => {
    const fetchMock = stubFetch({
      'resolve-profile-roles': { current: SYNTHESIZED_LEG, target: null },
    });

    await callAiResolveProfileRoles(INPUT, USER_ID);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/internal/taxonomy/resolve-profile-roles');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      current_role: 'Junior Legal Associate',
      allow_synthesis: true,
      user_id: USER_ID,
    });
  });

  it('sends a null user id rather than omitting the field when none is threaded', async () => {
    const fetchMock = stubFetch({
      'resolve-profile-roles': { current: null, target: null },
    });

    await callAiResolveProfileRoles(INPUT);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.allow_synthesis).toBe(true);
    expect(body.user_id).toBeNull();
  });

  it('still degrades to null on an AI HTTP error', async () => {
    // The synthesis flags must not change the degradation path.
    stubFetch({});

    expect(await callAiResolveProfileRoles(INPUT, USER_ID)).toBeNull();
  });
});

describe('resolveAndPersistProfileRoles — a synthesized leg', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('threads the user id into the outgoing request body', async () => {
    const { db } = makeDb([[PROFILE_ROW], []]);
    vi.mocked(getDb).mockReturnValue(db as never);
    const fetchMock = stubFetch({
      'resolve-profile-roles': { current: SYNTHESIZED_LEG, target: null },
      'propose-alias': { action: 'none' },
    });

    await resolveAndPersistProfileRoles(USER_ID, 'riser');
    await flushMicrotasks();

    const resolveCall = fetchMock.mock.calls.find(([url]) =>
      String(url).includes('resolve-profile-roles'),
    ) as [string, RequestInit];
    expect(JSON.parse(resolveCall[1].body as string)).toMatchObject({
      allow_synthesis: true,
      user_id: USER_ID,
    });
  });

  it('persists a low-confidence llm_synthesized leg and enqueues a proposal', async () => {
    const { db, updateSet, insertValues } = makeDb([[PROFILE_ROW], []]);
    vi.mocked(getDb).mockReturnValue(db as never);
    stubFetch({
      'resolve-profile-roles': { current: SYNTHESIZED_LEG, target: null },
      'propose-alias': {
        action: 'add_alias',
        level_id: 'synth_legal.junior_legal_associate',
        alias: 'Junior Legal Associate',
      },
    });

    const result = await resolveAndPersistProfileRoles(USER_ID, 'riser');
    await flushMicrotasks();

    expect(result?.current?.method).toBe('llm_synthesized');
    // The DTO is persisted unchanged — no special-casing for the new method.
    expect(updateSet).toHaveBeenCalledWith(
      expect.objectContaining({
        resolved_current_level_id: 'synth_legal.junior_legal_associate',
        role_resolution_meta: expect.objectContaining({
          current: expect.objectContaining({
            levelId: 'synth_legal.junior_legal_associate',
            trackId: 'synth_legal',
            method: 'llm_synthesized',
            confidence: 'low',
          }),
        }),
      }),
    );
    // confidence === 'low' already routes every synthesis into editorial review.
    expect(insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'pending', proposed_by: USER_ID }),
    );
  });

  it('does not enqueue a proposal for a high-confidence curated resolution', async () => {
    const { db, insertValues } = makeDb([[PROFILE_ROW], []]);
    vi.mocked(getDb).mockReturnValue(db as never);
    stubFetch({
      'resolve-profile-roles': {
        current: {
          ...SYNTHESIZED_LEG,
          level_id: 'product_ic_eng.sde_2',
          track_id: 'product_ic_eng',
          confidence: 'high',
          method: 'alias_exact',
          score: 1,
        },
        target: null,
      },
      'propose-alias': { action: 'none' },
    });

    await resolveAndPersistProfileRoles(USER_ID, 'riser');
    await flushMicrotasks();

    expect(insertValues).not.toHaveBeenCalled();
  });
});

// --- phase 3: the questionnaire target leg ----------------------------------

/** A synthesized level for an aspirational TARGET title. */
const SYNTHESIZED_TARGET_LEG = {
  level_id: 'synth_legal.chief_legal_officer',
  track_id: 'synth_legal',
  ordinal: 4,
  canonical_title: 'Chief Legal Officer',
  confidence: 'low' as const,
  method: 'llm_synthesized',
  score: 0.0,
};

const RISER_WITH_TARGET = {
  ...PROFILE_ROW,
  current_role: 'SDE-1',
  target_role: 'Chief Legal Officer',
  role_resolution_meta: null,
  questionnaire_target_level_id: null,
};

describe('resolveAndPersistProfileRoles — the questionnaire target leg', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opts into target synthesis on every request', async () => {
    const fetchMock = stubFetch({
      'resolve-profile-roles': { current: null, target: null },
    });

    await callAiResolveProfileRoles(INPUT, USER_ID);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    // The AI service's own flag is the real switch, so the backend's request
    // stays constant and the rollout is one env change on one service.
    expect(body.allow_target_synthesis).toBe(true);
    expect(body.allow_synthesis).toBe(true);
  });

  it('INVARIANT I1: persists the questionnaire target WITHOUT touching resolved_target_level_id', async () => {
    const { db, updateSet } = makeDb([[RISER_WITH_TARGET], []]);
    vi.mocked(getDb).mockReturnValue(db as never);
    stubFetch({
      'resolve-profile-roles': {
        current: null,
        // The AI service leaves the trajectory leg null for an aspirational
        // title, and hands the questionnaire its own level.
        target: null,
        questionnaire_target: SYNTHESIZED_TARGET_LEG,
      },
      'propose-alias': { action: 'none' },
    });

    await resolveAndPersistProfileRoles(USER_ID, 'riser');
    await flushMicrotasks();

    expect(updateSet).toHaveBeenCalledTimes(1);
    const written = updateSet.mock.calls[0][0] as Record<string, unknown>;

    // The whole point of the third column. If this ever flips, the Reality
    // Check starts scoring the user's goal against a level nobody holds.
    expect(written.resolved_target_level_id).toBeNull();
    expect(written.questionnaire_target_level_id).toBe(
      'synth_legal.chief_legal_officer',
    );

    const meta = written.role_resolution_meta as Record<string, unknown>;
    expect(meta.target).toBeUndefined();
    expect(meta.questionnaireTarget).toEqual(
      expect.objectContaining({
        levelId: 'synth_legal.chief_legal_officer',
        method: 'llm_synthesized',
        confidence: 'low',
      }),
    );
  });

  it('writes null for the new column when the AI service sends no questionnaire target', async () => {
    const { db, updateSet } = makeDb([[RISER_WITH_TARGET], []]);
    vi.mocked(getDb).mockReturnValue(db as never);
    stubFetch({
      'resolve-profile-roles': { current: SYNTHESIZED_LEG, target: null },
      'propose-alias': { action: 'none' },
    });

    await resolveAndPersistProfileRoles(USER_ID, 'riser');
    await flushMicrotasks();

    const written = updateSet.mock.calls[0][0] as Record<string, unknown>;
    expect(written.questionnaire_target_level_id).toBeNull();
    expect(
      (written.role_resolution_meta as Record<string, unknown>)
        .questionnaireTarget,
    ).toBeUndefined();
  });

  it('leaves a curated target in BOTH columns, because a curated level is a real goal', async () => {
    const curated = {
      level_id: 'engineering_management.em',
      track_id: 'engineering_management',
      ordinal: 5,
      canonical_title: 'Engineering Manager',
      confidence: 'high' as const,
      method: 'alias_exact',
      score: 100,
    };
    const { db, updateSet } = makeDb([
      [{ ...RISER_WITH_TARGET, target_role: 'Engineering Manager' }],
      [],
    ]);
    vi.mocked(getDb).mockReturnValue(db as never);
    stubFetch({
      'resolve-profile-roles': {
        current: SYNTHESIZED_LEG,
        target: curated,
        questionnaire_target: curated,
      },
      'propose-alias': { action: 'none' },
    });

    await resolveAndPersistProfileRoles(USER_ID, 'riser');
    await flushMicrotasks();

    const written = updateSet.mock.calls[0][0] as Record<string, unknown>;
    expect(written.resolved_target_level_id).toBe('engineering_management.em');
    expect(written.questionnaire_target_level_id).toBe(
      'engineering_management.em',
    );
  });

  it('allows 20s, not 15s, for a request that may synthesize two legs', async () => {
    // Regression guard on D8. Lowering this back restores the failure where the
    // abort discards a response whose synthetic rows are already committed.
    const spy = vi.spyOn(global, 'setTimeout');
    stubFetch({ 'resolve-profile-roles': { current: null, target: null } });

    await callAiResolveProfileRoles(INPUT, USER_ID);

    expect(spy.mock.calls.some(([, ms]) => ms === 20_000)).toBe(true);
    expect(spy.mock.calls.some(([, ms]) => ms === 15_000)).toBe(false);
    spy.mockRestore();
  });
});
