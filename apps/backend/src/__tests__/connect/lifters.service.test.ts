import { describe, expect, it } from 'vitest';
import {
  buildLifterTitle,
  compareLiftersByRating,
  computeBookable,
  mapExpertiseTags,
} from '../../services/connect-lifters.service';

describe('buildLifterTitle', () => {
  it('joins role and company', () => {
    expect(buildLifterTitle('Sr. Product Manager', 'Google India')).toBe(
      'Sr. Product Manager, Google India',
    );
  });

  it('returns role alone when company is missing', () => {
    expect(buildLifterTitle('Engineer', null)).toBe('Engineer');
  });

  it('returns empty string when both are missing', () => {
    expect(buildLifterTitle(null, undefined)).toBe('');
  });
});

describe('mapExpertiseTags', () => {
  it('caps tags at five', () => {
    expect(
      mapExpertiseTags(['a', 'b', 'c', 'd', 'e', 'f']),
    ).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('returns empty array for null input', () => {
    expect(mapExpertiseTags(null)).toEqual([]);
  });
});

describe('computeBookable', () => {
  it('is true only for accelerate', () => {
    expect(computeBookable('accelerate')).toBe(true);
    expect(computeBookable('rise')).toBe(false);
    expect(computeBookable('discover')).toBe(false);
  });
});

describe('compareLiftersByRating', () => {
  it('sorts higher ratings first', () => {
    const sorted = [
      { rating: 4.2, name: 'Bob' },
      { rating: 4.9, name: 'Alice' },
      { rating: 3.5, name: 'Carol' },
    ].sort(compareLiftersByRating);

    expect(sorted.map((c) => c.name)).toEqual(['Alice', 'Bob', 'Carol']);
  });

  it('places null ratings after rated lifters', () => {
    const sorted = [
      { rating: null, name: 'Zara' },
      { rating: 4.0, name: 'Amy' },
      { rating: null, name: 'Ben' },
    ].sort(compareLiftersByRating);

    expect(sorted.map((c) => c.name)).toEqual(['Amy', 'Ben', 'Zara']);
  });

  it('breaks ties by name', () => {
    const sorted = [
      { rating: null, name: 'Zara' },
      { rating: null, name: 'Amy' },
    ].sort(compareLiftersByRating);

    expect(sorted.map((c) => c.name)).toEqual(['Amy', 'Zara']);
  });
});
