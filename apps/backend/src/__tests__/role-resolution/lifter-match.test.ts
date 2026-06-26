import { describe, expect, it } from 'vitest';
import type { RoleResolutionLegMeta } from '../../db/schema/profiles';
import {
  computeJourneyFit,
  scoreLifterWithinTier,
} from '../../services/lifter-match.utils';

const leg = (
  levelId: string,
  trackId: string,
  ordinal: number,
): RoleResolutionLegMeta => ({
  levelId,
  trackId,
  ordinal,
  canonicalTitle: levelId,
  confidence: 'high',
  method: 'alias_exact',
  score: 100,
  resolvedAt: new Date().toISOString(),
  inputHash: 'abc',
});

describe('lifter-match.service', () => {
  it('prefers lifter who reached target track and ordinal', () => {
    const riserCurrent = leg('product_ic_eng.sde_2', 'product_ic_eng', 2);
    const riserTarget = leg('product_ic_eng.sde_3', 'product_ic_eng', 3);
    const staff = leg('product_ic_eng.sde_3', 'product_ic_eng', 3);
    const fit = computeJourneyFit(staff, {
      riserCurrent,
      riserTarget,
      neededSkillKeys: ['system_design'],
    });
    expect(fit).toBe(1.0);
  });

  it('scores within tier using skill and journey weights', () => {
    const score = scoreLifterWithinTier(2, 2, 1.0, false);
    expect(score).toBeGreaterThan(50);
    expect(score).toBeLessThanOrEqual(100);
  });
});
