import { createHash, randomBytes } from 'crypto';
import sanitizeHtml from 'sanitize-html';

const WORDS_PER_MINUTE = 200;
const MAX_TAGS = 10;

/** Collapses whitespace so duplicate detection ignores formatting differences. */
export function normaliseText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function contentHash(text: string): string {
  return createHash('sha256').update(normaliseText(text).toLowerCase()).digest('hex');
}

/**
 * Hashtags such as `#ProductDesign` or `#AI/ML`. Lower-cased, de-duplicated, capped.
 * A tag must start with a letter or digit so "#" alone, "##" and "C#" style text are ignored.
 */
export function extractHashtags(text: string): string[] {
  const out = new Set<string>();
  const re = /(?:^|[^\p{L}\p{N}_&])#([\p{L}\p{N}][\p{L}\p{N}_/-]{0,62})/gu;
  for (const m of text.matchAll(re)) {
    const tag = m[1]!.replace(/[/-]+$/, '').toLowerCase();
    if (tag) out.add(tag);
    if (out.size >= MAX_TAGS) break;
  }
  return [...out];
}

/** Lower-case alphanumerics only, used to compare a hashtag with a skill key/label. */
export function tagMatchKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Strips every tag/entity from HTML, leaving readable plain text. */
export function htmlToText(html: string): string {
  const stripped = sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} });
  return normaliseText(stripped.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&'));
}

export function wordCount(text: string): number {
  const t = normaliseText(text);
  return t ? t.split(' ').length : 0;
}

/** "10 min read" source value: at least one minute. */
export function readTimeMinutes(text: string): number {
  return Math.max(1, Math.ceil(wordCount(text) / WORDS_PER_MINUTE));
}

export function makeExcerpt(text: string, max = 200): string {
  const t = normaliseText(text);
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trimEnd()}…`;
}

export function slugify(title: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
    .replace(/-+$/, '');
  return base || 'article';
}

export function slugWithSuffix(title: string): string {
  return `${slugify(title)}-${randomBytes(3).toString('hex')}`;
}
