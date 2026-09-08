import { describe, expect, it } from 'vitest';
import {
  formatSalaryLpa,
  formatTimelineLabel,
  pathSourceBadge,
} from '@/lib/trajectory-card-display';

describe('pathSourceBadge', () => {
  it('uses explicit source when present', () => {
    expect(pathSourceBadge({ source: 'ai', catalogTrajectoryId: 'traj_x' })).toBe('ai');
    expect(pathSourceBadge({ source: 'curated' })).toBe('curated');
  });

  it('falls back to catalog id only when source is missing', () => {
    expect(pathSourceBadge({ catalogTrajectoryId: 'traj_x' })).toBe('curated');
    expect(pathSourceBadge({})).toBe('ai');
  });
});

describe('formatTimelineLabel', () => {
  it('collapses 1-1 years to 1 year', () => {
    expect(formatTimelineLabel('1-1 years')).toBe('1 year');
    expect(formatTimelineLabel('3-3 years')).toBe('3 years');
  });
});

describe('formatSalaryLpa', () => {
  it('omits Typ/LPA when salary is missing', () => {
    expect(formatSalaryLpa('—')).toBe('—');
    expect(formatSalaryLpa('')).toBe('—');
  });

  it('prefixes a numeric range with Typ, ₹ and LPA', () => {
    expect(formatSalaryLpa('8-25')).toBe('Typ ₹8-25 LPA');
    expect(formatSalaryLpa('45')).toBe('Typ ₹45 LPA');
  });

  it('inserts ₹ even when the input already has Typ/LPA', () => {
    expect(formatSalaryLpa('80-250 LPA')).toBe('Typ ₹80-250 LPA');
    expect(formatSalaryLpa('Typ 80-250 LPA')).toBe('Typ ₹80-250 LPA');
  });
});
