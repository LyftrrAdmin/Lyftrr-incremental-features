import { config } from '../../config';

/**
 * Shared HTML layout for every transactional email we send ourselves (Clerk's
 * own account emails and Zoho's invoice email have their own templates).
 * Built for email clients, not browsers: nested tables, inline styles only, a
 * fixed 600px column, system fonts (web fonts are stripped by most clients),
 * and a text wordmark rather than an image (SVG is blocked by Gmail and a
 * hosted PNG is a hotlink that can be blocked by default).
 *
 * Deliberately no buttons or deep links: the mobile app doesn't handle
 * deep-linking yet, so a "View session" button would land on the wrong thing.
 * The only link is the site address in the footer.
 *
 * Callers pass `bodyHtml` as trusted HTML: escape every interpolated value
 * (names, titles, topics — all user-controlled) with escapeHtml before it goes
 * in. renderDetailRows does that for its own cells.
 */

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

// Light page and card for readability in every mail client; brand colours are
// the dashboard family's tokens (apps/frontend globals.css): the dark header
// band is dash-header-bg (#060E16), the wordmark tagline is brand-green, the
// accent bar is the brand gradient (cyan -> green).
// Email clients can't do gradient text, so the gradient is only a background
// bar (with a solid fallback). Text on the light card is dark, and the
// emphasised value uses the dark teal auth-btn colour, not brand-green (1.6:1 on white).
const COLOR = {
  pageBg: '#F4F5F7',
  headerBg: '#060E16',
  card: '#FFFFFF',
  cardBorder: '#E5E7EB',
  heading: '#11161D',
  text: '#374151',
  label: '#6B7280',
  faint: '#6B7280',
  rule: '#E5E7EB',
  accent: '#16F3A2',
  emphasis: '#064655',
  gradient: 'linear-gradient(90deg,#0B9BC1 1.1%,#16F3A2 101.2%)',
  gradientFallback: '#0B9BC1',
} as const;

// Outfit/Urbanist are the app's fonts; they only render where installed (most
// email clients strip web fonts), so the system stack is the real fallback.
const FONT = "'Urbanist', 'Outfit', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export interface DetailRow {
  label: string;
  value: string;
  /** Bold, with a rule above — for the row that matters (e.g. amount paid). */
  emphasis?: boolean;
}

/** A label/value table. Labels and values are escaped here. */
export function renderDetailRows(rows: DetailRow[]): string {
  const body = rows
    .map((row) => {
      const rule = row.emphasis ? `border-top:1px solid ${COLOR.rule};` : '';
      const valueColor = row.emphasis ? COLOR.emphasis : COLOR.heading;
      const weight = row.emphasis ? 'font-weight:700;' : '';
      return (
        `<tr>` +
        `<td style="padding:10px 0;${rule}font-size:14px;color:${COLOR.label};">${escapeHtml(row.label)}</td>` +
        `<td align="right" style="padding:10px 0;${rule}font-size:14px;color:${valueColor};${weight}">${escapeHtml(row.value)}</td>` +
        `</tr>`
      );
    })
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">${body}</table>`;
}

/** A paragraph in the layout's body text style. `html` must already be escaped. */
export function renderParagraph(html: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:${COLOR.text};">${html}</p>`;
}

export interface EmailLayoutOptions {
  /** Large heading at the top of the card. */
  heading: string;
  /** Hidden inbox-preview text shown next to the subject in most clients. */
  preheader?: string;
  /** Trusted HTML — see the file header. */
  bodyHtml: string;
  /** Small print under the card content, e.g. "If you didn't make this payment…". */
  footnote?: string;
}

export function renderEmailLayout(opts: EmailLayoutOptions): string {
  // FRONTEND_URL can hold several comma-separated origins (dev lists localhost
  // too); the first is the public one. Never hardcode a domain here: dev is
  // *.lyftrr.ai, prod is app.lyftrr.com, and this is the only source that is
  // right in both.
  const appUrl = (config.FRONTEND_URL.split(',')[0] ?? '').trim().replace(/\/$/, '');
  const appHost = new URL(appUrl).host;
  const preheader = opts.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(opts.preheader)}</div>`
    : '';
  const footnote = opts.footnote
    ? `<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid ${COLOR.rule};font-size:12px;line-height:18px;color:${COLOR.faint};">${escapeHtml(opts.footnote)}</p>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${COLOR.pageBg};">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.pageBg}" style="background:${COLOR.pageBg};">
<tr><td align="center" style="padding:28px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:${FONT};">
    <tr><td bgcolor="${COLOR.headerBg}" style="background:${COLOR.headerBg};padding:22px 32px;border-radius:12px 12px 0 0;">
      <div style="font-size:22px;font-weight:800;letter-spacing:4px;color:#ffffff;">LYFTRR</div>
      <div style="margin-top:4px;font-size:12px;letter-spacing:1px;color:${COLOR.accent};">We Lift. You Rise.</div>
    </td></tr>
    <tr><td bgcolor="${COLOR.gradientFallback}" height="4" style="background:${COLOR.gradientFallback};background-image:${COLOR.gradient};height:4px;line-height:4px;font-size:0;">&nbsp;</td></tr>
    <tr><td bgcolor="${COLOR.card}" style="background:${COLOR.card};padding:32px;border:1px solid ${COLOR.cardBorder};border-top:0;border-radius:0 0 12px 12px;">
      <h1 style="margin:0 0 16px;font-size:22px;line-height:30px;font-weight:700;color:${COLOR.heading};">${escapeHtml(opts.heading)}</h1>
      ${opts.bodyHtml}
      ${footnote}
    </td></tr>
    <tr><td align="center" style="padding:22px 16px;font-size:12px;line-height:18px;color:${COLOR.faint};">
      Lyftrr &middot; AI-powered professional mentoring<br>
      <a href="${escapeHtml(appUrl)}" style="color:${COLOR.faint};text-decoration:underline;">${escapeHtml(appHost)}</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
