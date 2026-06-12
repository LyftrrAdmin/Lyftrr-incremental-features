import { describe, expect, it } from 'vitest';
import {
  buildLifterTitle,
  compareLiftersByRating,
  computeBookable,
  escapeLike,
  mapExpertiseTags,
  SEARCH_MAX_TOKENS,
  tokenizeSearch,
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

describe('tokenizeSearch', () => {
  it('splits a multi-word query into tokens', () => {
    expect(tokenizeSearch('product manager google')).toEqual([
      'product',
      'manager',
      'google',
    ]);
  });

  it('trims and collapses surrounding/inner whitespace', () => {
    expect(tokenizeSearch('  product   manager  ')).toEqual(['product', 'manager']);
  });

  it('returns a single token for a one-word query', () => {
    expect(tokenizeSearch('razorpay')).toEqual(['razorpay']);
  });

  it('returns empty for null, undefined, or whitespace-only input', () => {
    expect(tokenizeSearch(undefined)).toEqual([]);
    expect(tokenizeSearch(null)).toEqual([]);
    expect(tokenizeSearch('   ')).toEqual([]);
  });

  it('caps token count at SEARCH_MAX_TOKENS', () => {
    const many = Array.from({ length: 20 }, (_, i) => `t${i}`).join(' ');
    expect(tokenizeSearch(many)).toHaveLength(SEARCH_MAX_TOKENS);
  });
});

describe('escapeLike', () => {
  it('escapes ILIKE wildcards so they match literally', () => {
    expect(escapeLike('50%')).toBe('50\\%');
    expect(escapeLike('a_b')).toBe('a\\_b');
    expect(escapeLike('c\\d')).toBe('c\\\\d');
  });

  it('leaves ordinary text untouched', () => {
    expect(escapeLike('product')).toBe('product');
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
