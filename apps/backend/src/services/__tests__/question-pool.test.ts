import { describe, expect, it } from 'vitest';
import {
  composePool,
  type ExpectationRow,
  type PooledSkill,
} from '../question-pool';
import type { Relatedness } from '../relatedness';
import fixture from './fixtures/pool_composition_invariants.json';

type Case = {
  name: string;
  relatedness: Relatedness;
  targetLevel: string;
  currentLevel: string;
  targetRows: ExpectationRow[];
  currentRows: ExpectationRow[];
  expected: PooledSkill[];
  note: string;
};

const cases = fixture.cases as Case[];
const levels = fixture.levels as Record<string, ExpectationRow[]>;

const keys = (rows: { skillKey: string }[]) => new Set(rows.map((r) => r.skillKey));
const coreKeys = (rows: ExpectationRow[]) =>
  new Set(rows.filter((r) => r.importance === 'core').map((r) => r.skillKey));

describe('composePool', () => {
  it('runs against the full fixture', () => {
    expect(cases.length).toBeGreaterThanOrEqual(10);
    // The eleven curated levels plus the two synthesized examples.
    expect(Object.keys(levels)).toHaveLength(13);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(composePool(c.relatedness, c.targetRows, c.currentRows)).toEqual(
      c.expected,
    );
  });

  describe('I2 — case-3 leakage is zero (BLOCKING)', () => {
    it('never admits a key unique to the current level in a different_field pool', () => {
      const offenders: string[] = [];
      for (const c of cases.filter((x) => x.relatedness === 'different_field')) {
        const pool = composePool(c.relatedness, c.targetRows, c.currentRows);
        const targetKeys = keys(c.targetRows);
        for (const row of pool) {
          if (!targetKeys.has(row.skillKey)) {
            offenders.push(`${c.name}: ${row.skillKey}`);
          }
        }
        // And no row may be tagged as coming from the current leg.
        for (const row of pool) {
          if (row.origin === 'current') {
            offenders.push(`${c.name}: origin=current on ${row.skillKey}`);
          }
        }
      }
      expect(offenders).toEqual([]);
    });

    it('holds for every level pair in the fixture, not only the labelled cases', () => {
      // Exhaustive: all 13 levels against all 13, as a different_field move.
      const names = Object.keys(levels);
      const offenders: string[] = [];
      for (const t of names) {
        for (const c of names) {
          const pool = composePool('different_field', levels[t], levels[c]);
          const targetKeys = keys(levels[t]);
          for (const row of pool) {
            if (!targetKeys.has(row.skillKey)) offenders.push(`${c}->${t}: ${row.skillKey}`);
          }
        }
      }
      expect(offenders).toEqual([]);
    });
  });

  describe('A5 — case-1 foundation coverage', () => {
    // "Foundations" = the current level's core skills. A readiness check for the
    // next level up must not silently drop what the level below called core.
    const coverage = (pool: PooledSkill[], current: ExpectationRow[]) => {
      const need = coreKeys(current);
      if (need.size === 0) return 1;
      const have = keys(pool);
      let hit = 0;
      for (const k of need) if (have.has(k)) hit += 1;
      return hit / need.size;
    };

    it('is >= 0.90 across every same_track case', () => {
      const sameTrack = cases.filter((c) => c.relatedness === 'same_track');
      expect(sameTrack.length).toBeGreaterThanOrEqual(3);
      for (const c of sameTrack) {
        const pool = composePool(c.relatedness, c.targetRows, c.currentRows);
        expect(coverage(pool, c.currentRows)).toBeGreaterThanOrEqual(0.9);
      }
    });

    it('beats the naive "target only, always" baseline it exists to beat', () => {
      // The literal reading of the intent. Measured on sde_3 -> sde_4 the naive
      // pool omits api_design and mentoring, both core one level down.
      const c = cases.find((x) => x.name.startsWith('sde_3 -> sde_4'))!;
      const ours = coverage(
        composePool('same_track', c.targetRows, c.currentRows),
        c.currentRows,
      );
      const naive = coverage(
        c.targetRows.map((r) => ({ ...r, origin: 'target' as const })),
        c.currentRows,
      );
      expect(ours).toBe(1);
      expect(naive).toBeLessThan(0.9);
    });

    it('asks about api_design and mentoring on sde_3 -> sde_4, tagged as current', () => {
      const c = cases.find((x) => x.name.startsWith('sde_3 -> sde_4'))!;
      const pool = composePool('same_track', c.targetRows, c.currentRows);
      for (const k of ['api_design', 'mentoring']) {
        const row = pool.find((r) => r.skillKey === k);
        expect(row, `${k} must be in the pool`).toBeDefined();
        expect(row!.origin).toBe('current');
        expect(row!.importance).toBe('core');
      }
    });
  });

  describe('A6 — collision precedence', () => {
    const target: ExpectationRow = {
      skillKey: 'regulatory_compliance',
      importance: 'nice_to_have',
      minProficiency: 3,
    };
    const current: ExpectationRow = {
      skillKey: 'regulatory_compliance',
      importance: 'core',
      minProficiency: 1,
    };

    it('takes the bar from the target', () => {
      const [row] = composePool('same_track', [target], [current]);
      expect(row.minProficiency).toBe(3);
    });

    it('takes the stronger importance, even when that is the current level', () => {
      const [row] = composePool('same_track', [target], [current]);
      expect(row.importance).toBe('core');
    });

    it('takes the target importance when the target is the stronger one', () => {
      const [row] = composePool(
        'same_track',
        [{ ...target, importance: 'core' }],
        [{ ...current, importance: 'nice_to_have' }],
      );
      expect(row.importance).toBe('core');
      expect(row.minProficiency).toBe(3);
    });

    it('tags a collision as shared, not target or current', () => {
      const [row] = composePool('same_track', [target], [current]);
      expect(row.origin).toBe('shared');
    });

    it('prefers the target label and falls back to the current one', () => {
      const [a] = composePool(
        'same_track',
        [{ ...target, label: 'Target label' }],
        [{ ...current, label: 'Current label' }],
      );
      expect(a.label).toBe('Target label');
      const [b] = composePool('same_track', [target], [
        { ...current, label: 'Current label' },
      ]);
      expect(b.label).toBe('Current label');
    });
  });

  describe('structural guarantees', () => {
    it('orders core before nice_to_have, so a cap truncates the least important', () => {
      for (const c of cases) {
        const pool = composePool(c.relatedness, c.targetRows, c.currentRows);
        const lastCore = pool.reduce(
          (acc, r, i) => (r.importance === 'core' ? i : acc),
          -1,
        );
        const firstNice = pool.findIndex((r) => r.importance !== 'core');
        if (lastCore >= 0 && firstNice >= 0) {
          expect(lastCore).toBeLessThan(firstNice);
        }
      }
    });

    it('stamps an origin on every row', () => {
      for (const c of cases) {
        for (const row of composePool(c.relatedness, c.targetRows, c.currentRows)) {
          expect(['target', 'shared', 'current']).toContain(row.origin);
        }
      }
    });

    it('emits no duplicate skill keys', () => {
      for (const c of cases) {
        const pool = composePool(c.relatedness, c.targetRows, c.currentRows);
        expect(new Set(pool.map((r) => r.skillKey)).size).toBe(pool.length);
      }
    });

    it('returns an empty pool when the target has no rows, leaving the fallback to the caller', () => {
      for (const rel of ['same_track', 'same_function', 'different_field'] as const) {
        const pool = composePool(rel, [], levels['product_ic_eng.sde_3']);
        // same_track still unions in the foundations; the other two must be empty
        // so the caller drops to the degradation ladder rather than asking
        // current-role questions under a target-role framing.
        if (rel === 'same_track') expect(pool.length).toBeGreaterThan(0);
        else expect(pool).toEqual([]);
      }
    });

    it('is pure: does not mutate its inputs', () => {
      const t = structuredClone(levels['product_ic_eng.sde_4']);
      const c = structuredClone(levels['product_ic_eng.sde_3']);
      const tCopy = structuredClone(t);
      const cCopy = structuredClone(c);
      composePool('same_track', t, c);
      expect(t).toEqual(tCopy);
      expect(c).toEqual(cCopy);
    });

    it('same_function and different_field produce the same keys, differing only in origin', () => {
      const c = cases.find((x) => x.name.startsWith('sde_3 -> em'))!;
      const fn = composePool('same_function', c.targetRows, c.currentRows);
      const df = composePool('different_field', c.targetRows, c.currentRows);
      expect(fn.map((r) => r.skillKey)).toEqual(df.map((r) => r.skillKey));
      expect(fn.some((r) => r.origin === 'shared')).toBe(true);
      expect(df.every((r) => r.origin === 'target')).toBe(true);
    });
  });
});
