import { describe, it, expect } from 'vitest';
import { contentHash, extractHashtags, htmlToText, makeExcerpt, readTimeMinutes, slugify, tagMatchKey, wordCount } from '../../lib/feed-text';

describe('extractHashtags', () => {
  it('parses the Figma examples, lower-cased and de-duplicated', () => {
    expect(extractHashtags('Best books? #ProductDesign #AI/ML #DesignThinking #productdesign')).toEqual([
      'productdesign',
      'ai/ml',
      'designthinking',
    ]);
  });

  it('ignores lone hashes, C# style text and URL fragments', () => {
    expect(extractHashtags('I love C# and # alone and https://x.com/a#frag')).toEqual([]);
  });

  it('caps the number of tags', () => {
    const text = Array.from({ length: 30 }, (_, i) => `#t${i}`).join(' ');
    expect(extractHashtags(text)).toHaveLength(10);
  });

  it('matches a tag to a skill ignoring punctuation and case', () => {
    expect(tagMatchKey('AI/ML')).toBe(tagMatchKey('ai_ml'));
  });
});

describe('read time and text helpers', () => {
  it('is at least one minute and rounds up at 200 wpm', () => {
    expect(readTimeMinutes('short')).toBe(1);
    expect(readTimeMinutes(Array(401).fill('word').join(' '))).toBe(3);
    expect(readTimeMinutes(Array(2000).fill('word').join(' '))).toBe(10);
  });

  it('counts words after collapsing whitespace', () => {
    expect(wordCount('  a   b\n c ')).toBe(3);
    expect(wordCount('')).toBe(0);
  });

  it('strips html to text', () => {
    expect(htmlToText('<h2>Hello</h2><p>big <b>world</b></p>')).toBe('Hellobig world');
  });

  it('hash ignores case and spacing so duplicates are caught', () => {
    expect(contentHash('Hello   World')).toBe(contentHash('hello world'));
  });

  it('truncates excerpts and builds clean slugs', () => {
    expect(makeExcerpt('x'.repeat(300), 50)).toHaveLength(50);
    expect(slugify('5 PM Interview mistakes (and how to avoid them)!')).toBe('5-pm-interview-mistakes-and-how-to-avoid-them');
    expect(slugify('!!!')).toBe('article');
  });
});
