import sanitizeHtml, { type IOptions } from 'sanitize-html';
import { config } from '../config';

/**
 * Strict server-side allowlist for article HTML. Browser HTML is never trusted:
 * everything not listed here is dropped. Supports the editor toolbar:
 * paragraph/headings, bold/italic/underline/strike, text colour, font family,
 * bullet/numbered/check lists, alignment, line height, indent, links, images and
 * the "Button" CTA block (an https link with class `lyftrr-button`).
 */

const FONT_NAMES = [
  'Arial',
  'Helvetica',
  'Georgia',
  'Times New Roman',
  'Courier New',
  'Verdana',
  'Trebuchet MS',
  'Outfit',
  'Inter',
  'sans-serif',
  'serif',
  'monospace',
];
const FONT_ITEM = `["']?(?:${FONT_NAMES.map((f) => f.replace(/ /g, '\\s+')).join('|')})["']?`;
const FONT_FAMILY_RE = new RegExp(`^${FONT_ITEM}(?:\\s*,\\s*${FONT_ITEM})*$`, 'i');
const COLOR_RES = [
  /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i,
  /^rgb\(\s*(?:\d{1,3}\s*,\s*){2}\d{1,3}\s*\)$/i,
];

/** Public URL prefix every embedded image must start with (our own storage only). */
export function allowedImagePrefix(): string | null {
  return config.GCS_BUCKET ? `https://storage.googleapis.com/${config.GCS_BUCKET}/feed/` : null;
}

export function isOwnImageUrl(url: string | null | undefined, prefix = allowedImagePrefix()): boolean {
  return Boolean(url && prefix && url.startsWith(prefix) && !url.includes('..'));
}

export function isHttpsUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && Boolean(u.hostname);
  } catch {
    return false;
  }
}

export function sanitizeArticleHtml(html: string, imagePrefix: string | null = allowedImagePrefix()): string {
  const options: IOptions = {
    allowedTags: [
      'h1', 'h2', 'h3', 'h4', 'p', 'br', 'hr', 'blockquote', 'pre', 'code',
      'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'span', 'div', 'font',
      'ul', 'ol', 'li', 'label', 'input', 'a', 'img',
    ],
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'class'],
      img: ['src', 'alt', 'width', 'height'],
      input: ['type', 'checked', 'disabled'],
      ul: ['class', { name: 'data-type', values: ['taskList'] }, 'style'],
      li: ['class', { name: 'data-checked', values: ['true', 'false'] }, 'style'],
      p: ['style'],
      h1: ['style'],
      h2: ['style'],
      h3: ['style'],
      h4: ['style'],
      span: ['style'],
      div: ['style'],
      blockquote: ['style'],
    },
    allowedClasses: {
      a: ['lyftrr-button'],
      ul: ['lyftrr-checklist'],
      li: ['lyftrr-checklist-item'],
    },
    allowedStyles: {
      '*': {
        'text-align': [/^(?:left|right|center|justify)$/],
        color: COLOR_RES,
        'font-family': [FONT_FAMILY_RE],
        'line-height': [/^(?:1|1\.15|1\.5|2|2\.5|3)$/],
        'margin-left': [/^(?:\d{1,3})(?:px|em)$/],
        'text-indent': [/^(?:\d{1,3})(?:px|em)$/],
      },
    },
    allowedSchemes: ['https'],
    allowedSchemesByTag: { img: ['https'] },
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...(attribs['href'] ? { href: attribs['href'] } : {}),
          ...(attribs['class'] ? { class: attribs['class'] } : {}),
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
        },
      }),
      // Browsers' execCommand('foreColor' / 'fontName') emit <font color face>. Keep that formatting by turning it
      // into a <span style>; allowedStyles below still whitelists the values, so nothing unsafe gets through.
      font: (_tagName, attribs) => {
        const style = [
          attribs['color'] ? `color:${attribs['color']}` : '',
          attribs['face'] ? `font-family:${attribs['face']}` : '',
        ]
          .filter(Boolean)
          .join(';');
        const out: Record<string, string> = {};
        if (style) out['style'] = style;
        return { tagName: 'span', attribs: out };
      },
      input: (tagName, attribs) => ({
        tagName,
        attribs: { type: attribs['type'] ?? '', disabled: 'disabled', ...(attribs['checked'] !== undefined ? { checked: 'checked' } : {}) },
      }),
    },
    exclusiveFilter: (frame) => {
      if (frame.tag === 'img') return !isOwnImageUrl(frame.attribs['src'], imagePrefix);
      if (frame.tag === 'input') return frame.attribs['type'] !== 'checkbox';
      return false;
    },
  };

  // `a` without a valid https href is unwrapped to plain text by dropping the attribute set above;
  // sanitize-html removes non-https hrefs through allowedSchemes, leaving an inert <a>. Unwrap those.
  const cleaned = sanitizeHtml(html, options);
  return cleaned.replace(/<a(?![^>]*\shref=)[^>]*>([\s\S]*?)<\/a>/g, '$1');
}
