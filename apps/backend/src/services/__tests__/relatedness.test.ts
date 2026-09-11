import { describe, expect, it } from 'vitest';
import {
  classifyRelatedness,
  type MovementType,
  type Relatedness,
  type RelatednessLeg,
} from '../relatedness';
import fixture from './fixtures/relatedness_cases.json';

type Case = {
  name: string;
  current: RelatednessLeg | null;
  target: RelatednessLeg | null;
  movementType: MovementType | null;
  expected: Relatedness;
  note?: string;
};

const cases = fixture.cases as Case[];

describe('classifyRelatedness', () => {
  // Guards against a fixture that silently shrinks: a 1.000 agreement over two
  // remaining cases is not evidence of anything.
  it('runs against the full labelled fixture', () => {
    expect(cases.length).toBeGreaterThanOrEqual(55);
    expect(Object.keys(fixture.curatedTracks)).toHaveLength(6);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(classifyRelatedness(c.current, c.target, c.movementType)).toBe(
      c.expected,
    );
  });

  it('agrees with every fixture label (agreement 1.000)', () => {
    const disagreements = cases.filter(
      (c) =>
        classifyRelatedness(c.current, c.target, c.movementType) !== c.expected,
    );
    expect(disagreements.map((d) => d.name)).toEqual([]);
    expect(1 - disagreements.length / cases.length).toBe(1);
  });

  describe('pinned properties', () => {
    it('never consults industry: the three engineering tracks are all related to each other', () => {
      // product_ic_eng and engineering_management are industry "Technology";
      // it_services_ic is industry "Information Technology". All three share
      // function "engineering", so every cross pair is same_function despite
      // the industry boundary.
      const eng = [
        'product_ic_eng',
        'engineering_management',
        'it_services_ic',
      ];
      for (const a of eng) {
        for (const b of eng) {
          const got = classifyRelatedness(
            { trackId: a, function: 'engineering' },
            { trackId: b, function: 'engineering' },
            null,
          );
          expect(got).toBe(a === b ? 'same_track' : 'same_function');
        }
      }
    });

    it('treats an empty function as no evidence, not as a match', () => {
      expect(
        classifyRelatedness(
          { trackId: 'a', function: '' },
          { trackId: 'b', function: '' },
          'grow_in_track',
        ),
      ).toBe('different_field');
    });

    it('lets track identity outrank both function and the declaration', () => {
      expect(
        classifyRelatedness(
          { trackId: 'a', function: '' },
          { trackId: 'a', function: '' },
          'switch_careers',
        ),
      ).toBe('same_track');
    });

    it('lets the derived rule outrank a contradictory declaration', () => {
      // Declared "grow in track" while naming a target in another function:
      // the Riser must not get credit for transferable skills they lack.
      expect(
        classifyRelatedness(
          { trackId: 'synth_marketing', function: 'marketing' },
          { trackId: 'product_ic_eng', function: 'engineering' },
          'grow_in_track',
        ),
      ).toBe('different_field');
    });

    it('falls back generously when a leg is missing, so tier 4 stays non-regressive', () => {
      // No target leg means no target pool. Returning different_field here
      // would empty the pool and render an unavailable card where today a
      // working current-role questionnaire appears.
      for (const mv of ['grow_in_track', 'exploring', null] as const) {
        expect(
          classifyRelatedness(
            { trackId: 'product_ic_eng', function: 'engineering' },
            null,
            mv,
          ),
        ).toBe('same_track');
      }
      expect(
        classifyRelatedness(
          { trackId: 'product_ic_eng', function: 'engineering' },
          null,
          'switch_careers',
        ),
      ).toBe('different_field');
    });

    it('normalizes case and padding before comparing functions', () => {
      expect(
        classifyRelatedness(
          { trackId: 'a', function: 'Legal' },
          { trackId: 'b', function: ' legal ' },
          'switch_careers',
        ),
      ).toBe('same_function');
    });

    it('is pure: repeated calls with the same input give the same answer', () => {
      const a: RelatednessLeg = { trackId: 'x', function: 'legal' };
      const b: RelatednessLeg = { trackId: 'y', function: 'legal' };
      const first = classifyRelatedness(a, b, null);
      for (let i = 0; i < 5; i += 1) {
        expect(classifyRelatedness(a, b, null)).toBe(first);
      }
    });
  });
});
