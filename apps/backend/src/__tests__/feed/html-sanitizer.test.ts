import { describe, it, expect } from 'vitest';
import { sanitizeArticleHtml, isHttpsUrl, isOwnImageUrl } from '../../lib/html-sanitizer';

const PREFIX = 'https://storage.googleapis.com/lyftrr-public/feed/';
const clean = (html: string) => sanitizeArticleHtml(html, PREFIX);

describe('sanitizeArticleHtml', () => {
  it('removes scripts, event handlers, iframes and styles tags', () => {
    const out = clean('<p onclick="x()">Hi</p><script>alert(1)</script><iframe src="https://evil.test"></iframe><style>p{}</style>');
    expect(out).toBe('<p>Hi</p>');
  });

  it('keeps the editor formatting: headings, emphasis, lists, alignment, colour, font, line height, indent', () => {
    const out = clean(
      '<h2>Title</h2><p style="text-align:center;color:#19c6b0;font-family:Arial;line-height:1.5;margin-left:24px"><strong>b</strong><em>i</em><u>u</u><s>s</s></p>' +
        '<ul><li>a</li></ul><ol><li>b</li></ol>',
    );
    expect(out).toContain('<h2>Title</h2>');
    expect(out).toContain('text-align:center');
    expect(out).toContain('color:#19c6b0');
    expect(out).toContain('font-family:Arial');
    expect(out).toContain('line-height:1.5');
    expect(out).toContain('margin-left:24px');
    expect(out).toContain('<strong>b</strong>');
    expect(out).toContain('<ol><li>b</li></ol>');
  });

  it('keeps editor colour and font that arrive as <font> tags (browser execCommand output)', () => {
    const out = clean('<p><font color="#ff0000" face="Arial">red arial</font> <font color="javascript:x" face="Comic Sans MS">bad</font></p>');
    expect(out).toContain('color:#ff0000');
    expect(out).toContain('font-family:Arial');
    expect(out).not.toContain('<font');
    expect(out).not.toContain('javascript');
    expect(out).not.toContain('Comic');
    expect(out).toContain('bad'); // text survives, unsafe style dropped
  });

  it('keeps colour/font written as CSS spans, including spaced rgb() and quoted font names', () => {
    const out = clean('<p><span style="color: rgb(255, 0, 0); font-family: &quot;Times New Roman&quot;, serif">x</span></p>');
    expect(out).toContain('rgb(255, 0, 0)');
    expect(out).toContain('Times New Roman');
  });

  it('drops unsafe style values (url(), expression, unknown fonts, position)', () => {
    const out = clean('<p style="background:url(https://x.test/a.png);color:red;font-family:Comic Sans MS;position:fixed;text-align:left">x</p>');
    expect(out).not.toContain('url(');
    expect(out).not.toContain('position');
    expect(out).not.toContain('Comic');
    expect(out).not.toContain('color:red');
    expect(out).toContain('text-align:left');
  });

  it('keeps checklists as disabled checkboxes only', () => {
    const out = clean('<ul data-type="taskList" class="lyftrr-checklist"><li data-checked="true"><label><input type="checkbox" checked></label>done</li></ul><input type="text" value="x">');
    expect(out).toContain('type="checkbox"');
    expect(out).toContain('disabled');
    expect(out).not.toContain('type="text"');
  });

  it('allows only https links and forces rel/target', () => {
    const out = clean('<a href="https://lyftrr.com/x" onclick="y()">ok</a><a href="javascript:alert(1)">bad</a><a href="http://plain.test">plain</a><a href="data:text/html;base64,AAAA">data</a>');
    expect(out).toContain('href="https://lyftrr.com/x"');
    expect(out).toContain('rel="noopener noreferrer nofollow"');
    expect(out).toContain('target="_blank"');
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('http://plain.test');
    expect(out).not.toContain('data:text');
    expect(out).not.toContain('onclick');
    // the text of unsafe links survives as plain text
    expect(out).toContain('bad');
    expect(out).toContain('plain');
  });

  it('supports the Button block as an https link with the button class only', () => {
    const out = clean('<a class="lyftrr-button evil" href="https://lyftrr.com/book">Book a session</a><a class="lyftrr-button" href="http://x.test">no</a>');
    expect(out).toContain('class="lyftrr-button"');
    expect(out).not.toContain('evil');
    expect(out).not.toContain('http://x.test');
  });

  it('only allows images from our own storage', () => {
    const ok = `<img src="${PREFIX}u1/m1/800.webp" alt="a">`;
    expect(clean(ok)).toContain('src="https://storage.googleapis.com/lyftrr-public/feed/u1/m1/800.webp"');
    expect(clean('<img src="https://evil.test/a.png">')).toBe('');
    expect(clean('<img src="data:image/png;base64,AAAA">')).toBe('');
    expect(clean(`<img src="${PREFIX}../secret.png">`)).toBe('');
  });

  it('removes every image when no bucket is configured', () => {
    expect(sanitizeArticleHtml(`<img src="${PREFIX}a.webp">`, null)).toBe('');
  });
});

describe('url helpers', () => {
  it('validates https urls and own-storage urls', () => {
    expect(isHttpsUrl('https://lyftrr.com')).toBe(true);
    expect(isHttpsUrl('http://lyftrr.com')).toBe(false);
    expect(isHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isOwnImageUrl(`${PREFIX}a.webp`, PREFIX)).toBe(true);
    expect(isOwnImageUrl('https://x.test/a.webp', PREFIX)).toBe(false);
  });
});
