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
    return new NextResponse(crawlerPreviewHtml(request.url), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  const response = NextResponse.redirect(new URL('/auth/register', request.url));
  response.cookies.set(REF_COOKIE, code, {
    maxAge: REF_COOKIE_MAX_AGE_SECONDS,
    path: '/',
    sameSite: 'lax',
  });
  return response;
}
