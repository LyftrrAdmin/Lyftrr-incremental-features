/** Link helpers for spam control. Works on plain text and on sanitised HTML (hrefs are matched too). */

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s"'<>()]+/gi;

/** Built-in URL shorteners: they hide the real destination, so they are never allowed in Feed content. */
export const DEFAULT_BLOCKED_DOMAINS = [
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'cutt.ly', 'rb.gy', 'shorturl.at', 'tiny.cc', 'rebrand.ly',
];

export function extractLinkHosts(text: string): string[] {
  const hosts: string[] = [];
  for (const m of text.matchAll(URL_RE)) {
    const raw = m[0].replace(/[.,;:!?]+$/, '');
    try {
      const host = new URL(raw.startsWith('www.') ? `https://${raw}` : raw).hostname.toLowerCase().replace(/^www\./, '');
      if (host) hosts.push(host);
    } catch {
      /* not a parseable URL - ignore */
    }
  }
  return hosts;
}

export function hostMatchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** Lower-cases and strips protocol/path; returns null when the input is not a plausible domain. */
export function normaliseDomain(input: string): string | null {
  const d = input.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0] ?? '';
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d) ? d : null;
}
