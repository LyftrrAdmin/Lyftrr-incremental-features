import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../db', () => ({
  getDb: vi.fn(),
}));

import { getTableName } from 'drizzle-orm';
import { getDb } from '../../db';
import {
  reviewSyntheticLevel,
  reviewTaxonomyProposal,
} from '../taxonomy-editorial.service';

const ALIAS_PROPOSAL = {
  action: 'add_alias' as const,
  level_id: 'product_ic_eng.sde_2',
  alias: 'Senior SDE',
};

function makeDb(row: unknown) {
  const returning = vi.fn().mockResolvedValue(row ? [row] : []);
  const where = vi.fn().mockReturnValue({ returning });
  const set = vi.fn().mockReturnValue({ where });
  const update = vi.fn().mockReturnValue({ set });
  return { update, _set: set };
}

function stubFetch(body: unknown, ok = true, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok,
    status,
    json: async () => body,
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('reviewTaxonomyProposal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('applies an approved alias through the AI service', async () => {
    vi.mocked(getDb).mockReturnValue(makeDb({ id: 1, proposal: ALIAS_PROPOSAL }) as never);
    const fetchMock = stubFetch({
      applied: true,
      alias_key: 'seniorsde',
      level_id: 'product_ic_eng.sde_2',
      collided_with: null,
      reason: '',
    });

    const result = await reviewTaxonomyProposal(1, 'admin-1', 'approved');

    expect(result?.apply).toMatchObject({ applied: true, aliasKey: 'seniorsde' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/internal/taxonomy/apply-alias');
    expect(JSON.parse(init.body as string)).toMatchObject({
      level_id: 'product_ic_eng.sde_2',
      alias: 'Senior SDE',
      source: 'editorial_queue',
      proposal_id: 1,
    });
  });

  it('reports a collision without pretending the taxonomy changed', async () => {
    vi.mocked(getDb).mockReturnValue(makeDb({ id: 2, proposal: ALIAS_PROPOSAL }) as never);
    stubFetch({
      applied: false,
      alias_key: 'seniorsde',
      level_id: 'product_ic_eng.sde_2',
      collided_with: 'product_ic_eng.sde_3',
      reason: 'alias already claimed',
    });

    const result = await reviewTaxonomyProposal(2, 'admin-1', 'approved');

    expect(result?.apply?.applied).toBe(false);
    expect(result?.apply?.collidedWith).toBe('product_ic_eng.sde_3');
  });

  it('keeps the approval when the AI service is unreachable', async () => {
    // The reviewer's decision is already persisted; a network failure must not
    // discard it, only report that nothing was applied.
    vi.mocked(getDb).mockReturnValue(makeDb({ id: 3, proposal: ALIAS_PROPOSAL }) as never);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED')),
    );

    const result = await reviewTaxonomyProposal(3, 'admin-1', 'approved');

    expect(result?.row).toMatchObject({ id: 3 });
    expect(result?.apply).toEqual({ applied: false, reason: 'ai_unreachable' });
  });

  it('reports an AI HTTP error without throwing', async () => {
    vi.mocked(getDb).mockReturnValue(makeDb({ id: 4, proposal: ALIAS_PROPOSAL }) as never);
    stubFetch(null, false, 500);

    const result = await reviewTaxonomyProposal(4, 'admin-1', 'approved');

    expect(result?.apply).toEqual({ applied: false, reason: 'ai_http_500' });
  });

  it('does not call the AI service when the proposal is rejected', async () => {
    vi.mocked(getDb).mockReturnValue(makeDb({ id: 5, proposal: ALIAS_PROPOSAL }) as never);
    const fetchMock = stubFetch({});

    const result = await reviewTaxonomyProposal(5, 'admin-1', 'rejected');

    expect(result?.apply).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not call the AI service for a propose_level proposal', async () => {
    vi.mocked(getDb).mockReturnValue(
      makeDb({ id: 6, proposal: { action: 'propose_level', track_id: 'x' } }) as never,
    );
    const fetchMock = stubFetch({});

    const result = await reviewTaxonomyProposal(6, 'admin-1', 'approved');

    expect(result?.apply).toEqual({ applied: false, reason: 'not_an_alias_proposal' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns null for an unknown proposal id', async () => {
    vi.mocked(getDb).mockReturnValue(makeDb(null) as never);
    expect(await reviewTaxonomyProposal(99, 'admin-1', 'approved')).toBeNull();
  });
});

/**
 * Synthetic-level review (T19) and the profiles FK that makes reject possible
 * (T20). Every decision is run twice, with the second run seeing the state the
 * first one produced, because "idempotent" is the contract.
 */
describe('reviewSyntheticLevel', () => {
  const LEVEL_ID = 'synth_legal.junior_legal_associate';
  const CURATED_LEVEL_ID = 'product_ic_eng.sde_2';

  function synthesisRow(status = 'active') {
    return {
      normalizedTitle: 'juniorlegalassociate',
      rawTitle: 'Junior Legal Associate',
      status,
    };
  }

  type Op = {
    op: 'select' | 'update' | 'insert' | 'delete';
    table: string;
    payload?: unknown;
  };

  /**
   * Fake drizzle client. Row sets are queued per table in call order, and
   * `update().set().where()` doubles as the `.returning()` thenable so both
   * shapes the service uses resolve from the same queue.
   */
  function makeSyntheticDb(queues: Record<string, unknown[][]>) {
    const ops: Op[] = [];
    const take = (table: string) => {
      const q = queues[table];
      return q && q.length > 0 ? (q.shift() as unknown[]) : [];
    };
    const thenable = (rows: unknown[]) => {
      const p = Promise.resolve(rows);
      return {
        limit: () => p,
        returning: () => p,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        then: (res: unknown, rej: unknown) => p.then(res as any, rej as any),
      };
    };
    const client = {
      select: () => ({
        from: (table: unknown) => {
          const name = getTableName(table as never);
          ops.push({ op: 'select', table: name });
          return { where: () => thenable(take(name)) };
        },
      }),
      update: (table: unknown) => {
        const name = getTableName(table as never);
        return {
          set: (payload: unknown) => {
            ops.push({ op: 'update', table: name, payload });
            return { where: () => thenable(take(name)) };
          },
        };
      },
      insert: (table: unknown) => {
        const name = getTableName(table as never);
        return {
          values: (payload: unknown) => {
            ops.push({ op: 'insert', table: name, payload });
            const result = thenable([]);
            // The correct path upserts any skill key the catalog is missing, so
            // the builder has to offer the conflict clause the real one does.
            return Object.assign(result, {
              onConflictDoNothing: () => result,
            });
          },
        };
      },
      delete: (table: unknown) => {
        const name = getTableName(table as never);
        ops.push({ op: 'delete', table: name });
        return { where: () => thenable([]) };
      },
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(client),
    };
    return { client, ops };
  }

  const find = (ops: Op[], op: Op['op'], table: string) =>
    ops.filter((o) => o.op === op && o.table === table);

  /** The literal text of a drizzle `sql` fragment, minus its column chunks. */
  function sqlText(fragment: unknown): string {
    const chunks =
      (fragment as { queryChunks?: unknown[] } | undefined)?.queryChunks ?? [];
    return chunks
      .map((c) => {
        const v = (c as { value?: unknown }).value;
        if (Array.isArray(v)) return v.join('');
        return typeof v === 'string' ? v : '';
      })
      .join('');
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('promotes without moving the track id, and a repeat writes nothing', async () => {
    const first = makeSyntheticDb({
      role_level_synthesis: [[synthesisRow()]],
      role_levels: [[{ trackId: 'synth_legal' }]],
      role_level_skills: [[{ skillKey: 'contract_review' }]],
    });
    vi.mocked(getDb).mockReturnValue(first.client as never);

    const result = await reviewSyntheticLevel(LEVEL_ID, 'admin-1', {
      decision: 'promote',
      displayName: 'Legal',
    });

    expect(result).toMatchObject({ decision: 'promote', status: 'promoted', changed: true });

    // The id stays put: renaming it would strand every
    // profiles.resolved_current_level_id pointing at this level.
    const levelUpdate = find(first.ops, 'update', 'role_levels')[0];
    expect(levelUpdate?.payload).toEqual({ is_synthetic: false });
    const trackUpdate = find(first.ops, 'update', 'role_tracks')[0];
    expect(trackUpdate?.payload).toMatchObject({
      is_synthetic: false,
      display_name: 'Legal',
    });
    expect(trackUpdate?.payload).not.toHaveProperty('track_id');
    // The synthesis writer left these skills verified=false.
    expect(find(first.ops, 'update', 'skills')[0]?.payload).toMatchObject({
      verified: true,
    });
    expect(find(first.ops, 'update', 'role_level_synthesis')[0]?.payload).toMatchObject({
      status: 'promoted',
    });

    // Second run, against the state the first one produced.
    const second = makeSyntheticDb({
      role_level_synthesis: [[synthesisRow('promoted')]],
    });
    vi.mocked(getDb).mockReturnValue(second.client as never);

    const repeat = await reviewSyntheticLevel(LEVEL_ID, 'admin-1', {
      decision: 'promote',
    });

    expect(repeat).toMatchObject({ status: 'promoted', changed: false });
    expect(second.ops.filter((o) => o.op !== 'select')).toEqual([]);
  });

  it('replaces the expectation rows, and a repeat of the same set writes nothing', async () => {
    const wanted = [
      { skillKey: 'contract_review', importance: 'core' as const, minProficiency: 2 },
      { skillKey: 'legal_research', importance: 'nice_to_have' as const, minProficiency: 1 },
    ];
    const first = makeSyntheticDb({
      role_level_synthesis: [[synthesisRow()]],
      role_level_skills: [[{ skillKey: 'contract_review', importance: 'core', minProficiency: 3 }]],
    });
    vi.mocked(getDb).mockReturnValue(first.client as never);

    const result = await reviewSyntheticLevel(LEVEL_ID, 'admin-1', {
      decision: 'correct',
      skills: wanted,
    });

    expect(result).toMatchObject({ decision: 'correct', status: 'active', changed: true });
    expect(find(first.ops, 'delete', 'role_level_skills')).toHaveLength(1);
    expect(find(first.ops, 'insert', 'role_level_skills')[0]?.payload).toEqual([
      {
        level_id: LEVEL_ID,
        skill_key: 'contract_review',
        importance: 'core',
        min_proficiency: 2,
        source: 'editorial_review',
      },
      {
        level_id: LEVEL_ID,
        skill_key: 'legal_research',
        importance: 'nice_to_have',
        min_proficiency: 1,
        source: 'editorial_review',
      },
    ]);
    // The level and its alias survive — the users on it stay resolved.
    expect(find(first.ops, 'delete', 'role_levels')).toEqual([]);

    // Second run, with the corrected set already in place.
    const second = makeSyntheticDb({
      role_level_synthesis: [[synthesisRow()]],
      role_level_skills: [
        [
          { skillKey: 'legal_research', importance: 'nice_to_have', minProficiency: 1 },
          { skillKey: 'contract_review', importance: 'core', minProficiency: 2 },
        ],
      ],
    });
    vi.mocked(getDb).mockReturnValue(second.client as never);

    const repeat = await reviewSyntheticLevel(LEVEL_ID, 'admin-1', {
      decision: 'correct',
      skills: wanted,
    });

    expect(repeat).toMatchObject({ changed: false });
    expect(second.ops.filter((o) => o.op !== 'select')).toEqual([]);
  });

  it('clears referencing profiles before deleting the level, then re-points the title', async () => {
    // profiles_resolved_current_level_id_fkey has no cascade: without this the
    // delete fails while any profile still points at the level.
    const first = makeSyntheticDb({
      role_level_synthesis: [[synthesisRow()]],
      // Three profile updates now: current leg, trajectory target leg, and the
      // questionnaire target leg. user-2 references the level ONLY through the
      // questionnaire column, which is what makes the count meaningful -- an
      // implementation that skipped that column would report 1 affected Riser
      // where there are 2.
      profiles: [[{ userId: 'user-1' }], [], [{ userId: 'user-2' }]],
    });
    vi.mocked(getDb).mockReturnValue(first.client as never);
    const fetchMock = stubFetch({
      applied: true,
      alias_key: 'juniorlegalassociate',
      level_id: CURATED_LEVEL_ID,
      collided_with: null,
      reason: '',
    });

    const result = await reviewSyntheticLevel(LEVEL_ID, 'admin-1', {
      decision: 'reject',
      aliasLevelId: CURATED_LEVEL_ID,
    });

    expect(result).toMatchObject({
      decision: 'reject',
      status: 'rejected',
      changed: true,
      clearedProfiles: 2,
    });
    expect(result?.alias).toMatchObject({ applied: true });

    const profileUpdates = find(first.ops, 'update', 'profiles');
    expect(profileUpdates).toHaveLength(3);
    const [current, target, questionnaireTarget] = profileUpdates as [Op, Op, Op];
    const currentPayload = current.payload as Record<string, unknown>;
    expect(currentPayload.resolved_current_level_id).toBeNull();
    expect(sqlText(currentPayload.role_resolution_meta)).toContain("- 'current'");
    const targetPayload = target.payload as Record<string, unknown>;
    expect(targetPayload.resolved_target_level_id).toBeNull();
    expect(sqlText(targetPayload.role_resolution_meta)).toContain("- 'target'");
    // The questionnaire leg. Its column has ON DELETE SET NULL so the database
    // would clear the column regardless -- but the meta blob has no cascade of
    // any kind, so dropping the key from it is what actually matters here.
    const qtPayload = questionnaireTarget.payload as Record<string, unknown>;
    expect(qtPayload.questionnaire_target_level_id).toBeNull();
    expect(sqlText(qtPayload.role_resolution_meta)).toContain(
      "- 'questionnaireTarget'",
    );

    // Order matters: the profiles must be clear before the delete runs.
    const deleteIndex = first.ops.findIndex(
      (o) => o.op === 'delete' && o.table === 'role_levels',
    );
    const lastProfileIndex = first.ops.lastIndexOf(questionnaireTarget);
    expect(deleteIndex).toBeGreaterThan(lastProfileIndex);
    // Audited as rejected in the same transaction.
    expect(find(first.ops, 'update', 'role_level_synthesis')[0]?.payload).toMatchObject({
      status: 'rejected',
    });
    // Re-pointed only after the delete: apply-alias refuses a key another level
    // still owns, and the synthetic level owned this one until now.
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({
      level_id: CURATED_LEVEL_ID,
      alias: 'Junior Legal Associate',
    });
  });

  it('treats a repeated reject as a no-op rather than a 404', async () => {
    // The provenance row cascaded away with the level, so "already gone" is the
    // same answer as "just rejected".
    const second = makeSyntheticDb({ role_level_synthesis: [[]] });
    vi.mocked(getDb).mockReturnValue(second.client as never);
    const fetchMock = stubFetch({});

    const repeat = await reviewSyntheticLevel(LEVEL_ID, 'admin-1', {
      decision: 'reject',
      aliasLevelId: CURATED_LEVEL_ID,
    });

    expect(repeat).toMatchObject({ status: 'rejected', changed: false });
    expect(second.ops.filter((o) => o.op !== 'select')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects without an alias target when there is no curated level to point at', async () => {
    const db = makeSyntheticDb({
      role_level_synthesis: [[synthesisRow()]],
      profiles: [[], []],
    });
    vi.mocked(getDb).mockReturnValue(db.client as never);
    const fetchMock = stubFetch({});

    const result = await reviewSyntheticLevel(LEVEL_ID, 'admin-1', { decision: 'reject' });

    expect(result).toMatchObject({ changed: true, alias: null, clearedProfiles: 0 });
    expect(find(db.ops, 'delete', 'role_levels')).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns null for a level that was never synthesized', async () => {
    const db = makeSyntheticDb({ role_level_synthesis: [[]] });
    vi.mocked(getDb).mockReturnValue(db.client as never);

    expect(
      await reviewSyntheticLevel('product_ic_eng.sde_2', 'admin-1', { decision: 'promote' }),
    ).toBeNull();
    expect(
      await reviewSyntheticLevel('product_ic_eng.sde_2', 'admin-1', {
        decision: 'correct',
        skills: [{ skillKey: 'python', importance: 'core', minProficiency: 1 }],
      }),
    ).toBeNull();
  });

  it('creates catalog rows for any skill key the reviewer invents, before the expectations', async () => {
    // role_level_skills.skill_key has no foreign key, so a novel key inserts
    // happily there -- and then user_skills.skill_key, which does reference
    // skills(key), rejects the user's first answer. The questionnaire renders
    // perfectly and 500s on submit. Same failure the synthesis writer's step 3
    // exists to prevent; a reviewer typing a new key reaches it just as easily.
    const stub = makeSyntheticDb({
      role_level_synthesis: [[synthesisRow()]],
      role_level_skills: [[{ skillKey: 'old_key', importance: 'core', minProficiency: 1 }]],
    });
    vi.mocked(getDb).mockReturnValue(stub.client as never);

    const result = await reviewSyntheticLevel(LEVEL_ID, 'admin-1', {
      decision: 'correct',
      skills: [
        { skillKey: 'statute_research', importance: 'core', minProficiency: 2 },
        { skillKey: 'contract_review', importance: 'core', minProficiency: 2, label: 'Contract Review' },
      ],
    });

    expect(result?.changed).toBe(true);

    const skillInserts = find(stub.ops, 'insert', 'skills');
    expect(skillInserts).toHaveLength(1);
    expect(skillInserts[0]?.payload).toEqual([
      {
        key: 'statute_research',
        // Derived from the key when the reviewer supplies no label.
        label: 'Statute Research',
        category: 'other',
        verified: false,
      },
      {
        key: 'contract_review',
        label: 'Contract Review',
        category: 'other',
        verified: false,
      },
    ]);

    // Order matters: the catalog rows have to exist before anything can point
    // at them, and both have to be inside the one transaction.
    const skillsAt = stub.ops.findIndex((o) => o.op === 'insert' && o.table === 'skills');
    const expectationsAt = stub.ops.findIndex(
      (o) => o.op === 'insert' && o.table === 'role_level_skills',
    );
    expect(skillsAt).toBeGreaterThanOrEqual(0);
    expect(skillsAt).toBeLessThan(expectationsAt);
  });
});
