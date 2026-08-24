import { NextRequest, NextResponse } from 'next/server';
import { config } from '@/config';

const REF_COOKIE = 'lyftrr_ref';
const REF_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

// Social-share link-preview crawlers don't follow redirects and don't execute
// JS — they fetch the URL once and read whatever HTML/meta tags come back. A
// plain redirect response (what every other visitor gets) looks empty to them,
// which is why LinkedIn/etc previously rendered a blank share card for this
// link. Recognize the known crawler user-agents and serve them a real HTML
// page with Open Graph tags instead; everyone else keeps the existing
// click-tracked redirect straight to signup.
const CRAWLER_USER_AGENT_RE =
  /LinkedInBot|facebookexternalhit|Facebot|Twitterbot|WhatsApp|Slackbot|TelegramBot|Discordbot|Pinterest|redditbot/i;

// Only needed for the crawler-preview branch below, whose Open Graph og:url
// meta tag is read by external crawlers with no "current page" of their own,
// so it must be a real absolute URL. Behind Caddy (and any reverse proxy),
// the raw request URL Next.js sees can resolve to the container's own
// internal hostname/port instead of the public-facing one — standard proxy
// headers carry the real client-facing host — prefer those, and only fall
// back to the request's own origin if a proxy genuinely isn't in front of it
// (e.g. local dev). The real user-facing redirect below no longer depends on
// this at all — it uses a relative Location header instead (see GET), which
// the browser resolves against whatever origin it's actually on, so it can't
// be affected by this class of bug.
function resolveExternalOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedHost) {
    const forwardedProto = request.headers.get('x-forwarded-proto') ?? 'https';
    return `${forwardedProto}://${forwardedHost}`;
  }
  return request.nextUrl.origin;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function crawlerPreviewHtml(shareUrl: string): string {
  const title = 'Join me on LYFTRR™';
  const description =
    "I'm using LYFTRR to build an AI-powered career trajectory and connect with mentors. Come build yours.";
  const url = escapeHtml(shareUrl);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<meta property="og:type" content="website" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${escapeHtml(description)}" />
<meta property="og:url" content="${url}" />
<meta name="twitter:card" content="summary" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${escapeHtml(description)}" />
</head>
<body>${title} — ${escapeHtml(description)}</body>
</html>`;
}

// GET /r/[code] — a Riser's shareable referral link. Records the click
// (best-effort — never blocks the redirect), sets a cookie carrying the code
// forward to /auth/register, and redirects to signup.
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  try {
    await fetch(`${config.NEXT_PUBLIC_API_URL}/api/referrals/click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
  } catch {
    // Click tracking is best-effort — never let it block the redirect.
  }

  const userAgent = request.headers.get('user-agent') ?? '';
  if (CRAWLER_USER_AGENT_RE.test(userAgent)) {
    const origin = resolveExternalOrigin(request);
    return new NextResponse(crawlerPreviewHtml(`${origin}/r/${code}`), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  // Relative Location header (no scheme/host) — the browser resolves this
  // against whatever origin it's actually on, so the redirect can never land
  // on the wrong host regardless of what this server/any proxy in front of
  // it thinks its own origin is. `?ref=` is also passed through directly
  // (RefCapture already recognizes this exact param as a fallback path for
  // when a signup didn't go through /r/[code]), on top of the existing
  // cookie, for defense-in-depth if cookies are ever blocked/stripped.
  const response = new NextResponse(null, {
    status: 307,
    headers: { Location: `/auth/register?ref=${encodeURIComponent(code)}` },
  });
  response.cookies.set(REF_COOKIE, code, {
    maxAge: REF_COOKIE_MAX_AGE_SECONDS,
    path: '/',
    sameSite: 'lax',
  });
  return response;
}
