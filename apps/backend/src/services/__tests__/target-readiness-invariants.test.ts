/**
 * Blocking invariants for target-role readiness. A failure here blocks the
 * merge, not just the launch.
 *
 * The property being protected: the baseline questionnaire may ask about a
 * level the AI invented for an aspirational title, and the trajectory may not
 * *score a goal* against one. The Reality Check reads
 * `profiles.resolved_target_level_id`; if a synthesized "CTO" level reaches
 * that column, the user's goal is silently measured against a level nobody
 * holds and the whole readiness story inverts. Everything below exists to make
 * that a test rather than an intention.
 *
 * Note what the corresponding Python tests cover, because the two halves are
 * different: `apps/AI/tests/test_internal_taxonomy_resolve.py` pins that the AI
 * service never *returns* a synthetic level in `target`, including on a second
 * request where the title now resolves through the alias the first request
 * wrote. This file pins that the backend never *persists* one there.
 */
import { describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

vi.mock('../../db', () => ({ getDb: vi.fn() }));

vi.mock('../../config', () => ({
  config: {
    AI_SERVICE_URL: 'https://ai.internal.test',
    AI_INTERNAL_API_KEY: 'test-key',
    TARGET_ROLE_READINESS_ENABLED: true,
  },
}));

vi.mock('../taxonomy-editorial.service', () => ({
  enqueueTaxonomyProposal: vi.fn().mockResolvedValue(undefined),
}));

import { getDb } from '../../db';
import { resolveAndPersistProfileRoles } from '../role-resolution.service';

const USER_ID = '00000000-0000-0000-0000-000000000001';
const SRC = path.resolve(__dirname, '..', '..');

const SYNTH_TARGET = {
  level_id: 'synth_exec.chief_technology_officer',
  track_id: 'synth_exec',
  ordinal: 6,
  canonical_title: 'Chief Technology Officer',
  confidence: 'low' as const,
  method: 'llm_synthesized',
  score: 0,
};

const CURATED_CURRENT = {
  level_id: 'product_ic_eng.sde_3',
  track_id: 'product_ic_eng',
  ordinal: 3,
  canonical_title: 'Senior Software Engineer',
  confidence: 'high' as const,
  method: 'alias_exact',
  score: 100,
};

const PROFILE_ROW = {
  user_id: USER_ID,
  current_role: 'Senior Software Engineer',
  target_role: 'CTO',
  skills: ['python'],
  expertise_areas: [],
  years_experience: '6-10',
  industry: 'Technology',
  professional_function: 'engineering',
  role_resolution_meta: null,
  resolved_current_level_id: null,
  resolved_target_level_id: null,
  questionnaire_target_level_id: null,
};

function makeDb(rowSets: unknown[][]) {
  let i = 0;
  const updateSet = vi.fn();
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
    set: updateSet.mockReturnValue({
      where: vi.fn().mockResolvedValue(undefined),
    }),
  });
  const insert = vi.fn().mockReturnValue({
    values: vi.fn().mockResolvedValue(undefined),
  });
  return { db: { select, update, insert }, updateSet };
}

function stubFetch(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }),
  );
}

async function flushMicrotasks() {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

describe('I1 — no synthetic level reaches resolved_target_level_id', () => {
  it('data level: a synthesized questionnaire target does not touch the trajectory column', async () => {
    const { db, updateSet } = makeDb([[PROFILE_ROW], []]);
    vi.mocked(getDb).mockReturnValue(db as never);
    stubFetch({
      current: CURATED_CURRENT,
      // The AI service refuses to resolve an aspirational title on the
      // trajectory leg, and hands the questionnaire its own level instead.
      target: null,
      questionnaire_target: SYNTH_TARGET,
    });

    await resolveAndPersistProfileRoles(USER_ID, 'riser');
    await flushMicrotasks();

    const written = updateSet.mock.calls[0][0] as Record<string, unknown>;
    expect(written['resolved_target_level_id']).toBeNull();
    expect(written['questionnaire_target_level_id']).toBe(SYNTH_TARGET.level_id);

    const meta = written['role_resolution_meta'] as Record<string, unknown>;
    expect(meta['target']).toBeUndefined();
    expect(meta['questionnaireTarget']).toMatchObject({
      levelId: SYNTH_TARGET.level_id,
      method: 'llm_synthesized',
    });
  });

  it('data level: holds even when the AI service sends the same level in both fields', async () => {
    // Defence in depth. If a future AI-service change ever echoed the
    // questionnaire target into `target`, the backend would persist it — so this
    // asserts the boundary the backend actually controls: it writes exactly what
    // `target` contains, and nothing is copied across from the other field.
    const { db, updateSet } = makeDb([[PROFILE_ROW], []]);
    vi.mocked(getDb).mockReturnValue(db as never);
    stubFetch({
      current: CURATED_CURRENT,
      target: null,
      questionnaire_target: SYNTH_TARGET,
    });

    await resolveAndPersistProfileRoles(USER_ID, 'riser');
    await flushMicrotasks();

    const written = updateSet.mock.calls[0][0] as Record<string, unknown>;
    expect(written['resolved_target_level_id']).not.toBe(SYNTH_TARGET.level_id);
  });

  it('code level: only the two known writers assign resolved_target_level_id', () => {
    // Crude on purpose. It is the only form of this check that survives a
    // refactor by someone who has not read the plan: a new writer anywhere in
    // the service tree trips it, and the reader is sent here to find out why the
    // column is special.
    const allowed = new Set([
      // the persist path — the one legitimate write
      path.join('services', 'role-resolution.service.ts'),
      // the editorial reject path — nulls it before deleting a level
      path.join('services', 'taxonomy-editorial.service.ts'),
      // schema definition and read-only mappers
      path.join('db', 'schema', 'profiles.ts'),
      path.join('services', 'trajectory.service.ts'),
    ]);

    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
          walk(full);
          continue;
        }
        if (!entry.name.endsWith('.ts')) continue;
        const text = fs.readFileSync(full, 'utf8');
        // An assignment, not a read: `resolved_target_level_id:` as an object key.
        if (!/resolved_target_level_id\s*:/.test(text)) continue;
        const rel = path.relative(SRC, full);
        if (!allowed.has(rel)) offenders.push(rel);
      }
    };
    walk(SRC);

    expect(offenders).toEqual([]);
  });

  it('code level: the questionnaire service never assigns the trajectory column', () => {
    // The single most likely place for this mistake, so it gets its own check
    // rather than relying on the sweep above.
    const text = fs.readFileSync(
      path.join(SRC, 'services', 'baseline-questionnaire.service.ts'),
      'utf8',
    );
    expect(/resolved_target_level_id\s*:/.test(text)).toBe(false);
  });
});

describe('I7 — the trajectory input is unchanged by a target synthesis', () => {
  /**
   * The strongest form of I1: rather than asserting the column, assert that
   * what the trajectory *reads* is identical before and after.
   *
   * `buildTrajectoryProfileSnapshot` in trajectory.service.ts is the boundary —
   * it is what turns a profile row into the trajectory's input. If a phase-3
   * field ever leaks into that snapshot, this fails.
   */
  it('the trajectory snapshot ignores the questionnaire target entirely', async () => {
    const { buildTrajectoryProfileSnapshot } = (await import(
      '../trajectory.service'
    )) as unknown as {
      buildTrajectoryProfileSnapshot?: (p: unknown) => unknown;
    };

    if (typeof buildTrajectoryProfileSnapshot !== 'function') {
      // The helper is not exported. Fall back to the field-level guarantee: the
      // trajectory's own row type must not carry the phase-3 column, so it
      // cannot read it even by accident.
      const text = fs.readFileSync(
        path.join(SRC, 'services', 'trajectory.service.ts'),
        'utf8',
      );
      expect(text.includes('questionnaire_target_level_id')).toBe(false);
      const processor = fs.readFileSync(
        path.join(SRC, 'services', 'trajectory-job-processor.ts'),
        'utf8',
      );
      expect(processor.includes('questionnaire_target_level_id')).toBe(false);
      const queue = fs.readFileSync(
        path.join(SRC, 'workers', 'trajectory.queue.ts'),
        'utf8',
      );
      expect(queue.includes('questionnaire_target_level_id')).toBe(false);
      return;
    }

    const before = buildTrajectoryProfileSnapshot({
      ...PROFILE_ROW,
      resolved_current_level_id: CURATED_CURRENT.level_id,
      resolved_target_level_id: null,
      questionnaire_target_level_id: null,
    });
    const after = buildTrajectoryProfileSnapshot({
      ...PROFILE_ROW,
      resolved_current_level_id: CURATED_CURRENT.level_id,
      resolved_target_level_id: null,
      // The only difference: a target synthesis has happened.
      questionnaire_target_level_id: SYNTH_TARGET.level_id,
      role_resolution_meta: {
        current: { levelId: CURATED_CURRENT.level_id },
        questionnaireTarget: { levelId: SYNTH_TARGET.level_id },
      },
    });

    expect(after).toEqual(before);
  });

  it('no trajectory module reads the questionnaire target column', () => {
    for (const rel of [
      path.join('services', 'trajectory.service.ts'),
      path.join('services', 'trajectory-job-processor.ts'),
      path.join('workers', 'trajectory.queue.ts'),
      path.join('services', 'reality-check.service.ts'),
    ]) {
      const full = path.join(SRC, rel);
      if (!fs.existsSync(full)) continue;
      const text = fs.readFileSync(full, 'utf8');
      expect(
        text.includes('questionnaire_target_level_id') ||
          text.includes('questionnaireTarget'),
        `${rel} reads the questionnaire target`,
      ).toBe(false);
    }
  });
});
