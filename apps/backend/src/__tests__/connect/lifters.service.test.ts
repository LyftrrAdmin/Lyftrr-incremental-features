import { describe, expect, it } from 'vitest';
import {
  buildLifterTitle,
  compareLiftersByRating,
  computeBookable,
  escapeLikePattern,
  mapExpertiseTags,
  splitSearchKeywords,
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

describe('splitSearchKeywords', () => {
  it('splits a multi-word query into keywords', () => {
    expect(splitSearchKeywords('product manager google')).toEqual([
      'product',
      'manager',
      'google',
    ]);
  });

  it('trims and collapses surrounding/inner whitespace', () => {
    expect(splitSearchKeywords('  product   manager  ')).toEqual(['product', 'manager']);
  });

  it('returns a single keyword for a one-word query', () => {
    expect(splitSearchKeywords('razorpay')).toEqual(['razorpay']);
  });

  it('returns empty for null, undefined, or whitespace-only input', () => {
    expect(splitSearchKeywords(undefined)).toEqual([]);
    expect(splitSearchKeywords(null)).toEqual([]);
    expect(splitSearchKeywords('   ')).toEqual([]);
  });
});

describe('escapeLikePattern', () => {
  it('escapes ILIKE metacharacters so they match literally', () => {
    expect(escapeLikePattern('50%')).toBe('50\\%');
    expect(escapeLikePattern('a_b')).toBe('a\\_b');
    expect(escapeLikePattern('c\\d')).toBe('c\\\\d');
  });

  it('leaves ordinary text untouched', () => {
    expect(escapeLikePattern('product')).toBe('product');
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
