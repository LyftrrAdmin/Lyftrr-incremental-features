import { NextRequest, NextResponse } from 'next/server';
import { config } from '@/config';

const REF_COOKIE = 'lyftrr_ref';
const REF_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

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

  const response = NextResponse.redirect(new URL('/auth/register', request.url));
  response.cookies.set(REF_COOKIE, code, {
    maxAge: REF_COOKIE_MAX_AGE_SECONDS,
    path: '/',
    sameSite: 'lax',
  });
  return response;
}
