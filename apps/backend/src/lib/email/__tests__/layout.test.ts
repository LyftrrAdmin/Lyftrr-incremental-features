import { describe, it, expect, vi } from 'vitest';

// layout.ts reads FRONTEND_URL through config at import time. Dev lists several
// comma-separated origins; the first is the public one.
vi.hoisted(() => {
  process.env['FRONTEND_URL'] = 'https://app.lyftrr.com,http://localhost:3000';
});

import { escapeHtml, renderDetailRows, renderEmailLayout, renderParagraph } from '../layout';

const render = (over: Partial<Parameters<typeof renderEmailLayout>[0]> = {}) =>
  renderEmailLayout({ heading: 'Hello', bodyHtml: renderParagraph('Body'), ...over });

describe('renderEmailLayout', () => {
  it('shows the brand header, heading, body and footnote', () => {
    const html = render({ heading: 'Payment received', footnote: 'Automated receipt.' });

    expect(html).toContain('LYFTRR');
    expect(html).toContain('We Lift. You Rise.');
    expect(html).toContain('Payment received');
    expect(html).toContain('Body');
    expect(html).toContain('Automated receipt.');
  });

  it('takes the footer site address from the first FRONTEND_URL origin — never a hardcoded domain', () => {
    const html = render();

    expect(html).toContain('href="https://app.lyftrr.com"');
    expect(html).toContain('>app.lyftrr.com</a>');
    expect(html).not.toContain('localhost');
    expect(html).not.toContain('lyftrr.ai');
  });

  it('has no buttons or deep links — the only link is the footer site address', () => {
    const links = render().match(/<a\s[^>]*href="[^"]*"/g) ?? [];

    expect(links).toEqual(['<a href="https://app.lyftrr.com"']);
  });

  it('escapes the heading and the preheader', () => {
    const html = render({ heading: '<script>x</script>', preheader: '"><img src=x>' });

    expect(html).not.toContain('<script>x</script>');
    expect(html).not.toContain('<img src=x>');
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
  });
});

describe('renderDetailRows', () => {
  it('escapes labels and values', () => {
    const html = renderDetailRows([{ label: 'A&B', value: '<i>x</i>' }]);

    expect(html).toContain('A&amp;B');
    expect(html).toContain('&lt;i&gt;x&lt;/i&gt;');
    expect(html).not.toContain('<i>');
  });

  it('marks the emphasised row with a rule and bold text', () => {
    const html = renderDetailRows([{ label: 'Total', value: '₹1', emphasis: true }, { label: 'Id', value: 'x' }]);
    const [emphasised, plain] = html.split('</tr>');

    expect(emphasised).toContain('border-top');
    expect(emphasised).toContain('font-weight:700');
    expect(plain).not.toContain('font-weight:700');
  });
});

describe('escapeHtml', () => {
  it('escapes the five HTML-significant characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});
