import { describe, expect, it } from 'vitest';
import { buildRefinementStatus } from '../../services/trajectory-refinement';

describe('buildRefinementStatus', () => {
  it('discover cannot refine', () => {
    const s = buildRefinementStatus({
      plan: 'discover',
      isFirstRefinement: true,
      lastRefinedAt: null,
      refinementLogDates: [],
      refinementLimit: 0,
      cooldownDays: 0,
    });
    expect(s.canRefine).toBe(false);
  });

  it('accelerate has no cooldown', () => {
    const s = buildRefinementStatus({
      plan: 'accelerate',
      isFirstRefinement: false,
      lastRefinedAt: new Date('2026-05-01T00:00:00Z'),
      refinementLogDates: [],
      refinementLimit: null,
      cooldownDays: 0,
    });
    expect(s.canRefine).toBe(true);
    expect(s.cooldownDays).toBe(0);
  });

  it('rise blocks within 7 days after first refinement', () => {
    const last = new Date('2026-05-01T12:00:00Z');
    const s = buildRefinementStatus({
      plan: 'rise',
      isFirstRefinement: false,
      lastRefinedAt: last,
      refinementLogDates: [last],
      now: new Date('2026-05-03T12:00:00Z'),
      refinementLimit: 5,
      cooldownDays: 7,
    });
    expect(s.canRefine).toBe(false);
    expect(s.nextRefineAt).toBeTruthy();
  });
});
