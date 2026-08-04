import { describe, it, expect } from 'vitest';
import { skillOverlapScore, stageProximityScore, scorePeerMatch } from '../peer-match.utils';
import type { RoleResolutionLegMeta } from '../../db/schema/profiles';

function stage(trackId: string, ordinal: number): RoleResolutionLegMeta {
  return {
    levelId: `${trackId}.l${ordinal}`,
    trackId,
    ordinal,
    canonicalTitle: 'Test Level',
    confidence: 'high',
    method: 'test',
    score: 1,
    resolvedAt: new Date(0).toISOString(),
    inputHash: 'test-hash',
  };
}

describe('skillOverlapScore', () => {
  it('is 0 when either side has no skills', () => {
    expect(skillOverlapScore([], ['react'])).toBe(0);
    expect(skillOverlapScore(['react'], [])).toBe(0);
  });

  it('is 1 for identical skill sets', () => {
    expect(skillOverlapScore(['react', 'node'], ['react', 'node'])).toBe(1);
  });

  it('computes Jaccard similarity for partial overlap', () => {
    // intersection=1 (react), union=3 (react,node,python) -> 1/3
    expect(skillOverlapScore(['react', 'node'], ['react', 'python'])).toBeCloseTo(1 / 3);
  });
});

describe('stageProximityScore', () => {
  it('returns "unknown" band when either side has no resolved stage', () => {
    expect(stageProximityScore(undefined, undefined)).toBe(0.3);
  });

  it('scores same-track same-ordinal as sameLevel (1.0)', () => {
    const a = stage('x', 2);
    expect(stageProximityScore(a, { ...a })).toBe(1.0);
  });

  it('scores same-track one-ordinal-apart lower than same-level', () => {
    expect(stageProximityScore(stage('x', 2), stage('x', 3))).toBe(0.7);
  });

  it('scores different tracks as distant regardless of ordinal', () => {
    expect(stageProximityScore(stage('x', 2), stage('y', 2))).toBe(0.2);
  });
});

describe('scorePeerMatch', () => {
  it('scores a strong match (shared skills, same stage, same industry) near 100', () => {
    const stageA = stage('x', 2);
    const score = scorePeerMatch({
      skillsA: ['react', 'node'],
      skillsB: ['react', 'node'],
      stageA,
      stageB: { ...stageA },
      industryA: 'fintech',
      industryB: 'fintech',
    });
    expect(score).toBe(100);
  });

  it('scores a weak match (no shared skills, distant stage, different industry) near 0', () => {
    const score = scorePeerMatch({
      skillsA: ['react'],
      skillsB: ['cooking'],
      stageA: stage('x', 0),
      stageB: stage('y', 9),
      industryA: 'fintech',
      industryB: 'agriculture',
    });
    expect(score).toBeLessThan(20);
  });
});
